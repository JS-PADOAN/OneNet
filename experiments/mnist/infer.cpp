// Single-image CPU inference. The Python loader validates shapes and owns the buffers.
#include <algorithm>
#include <chrono>
#include <cstdint>
#include <limits>
#ifdef __APPLE__
#include <libproc.h>
#include <unistd.h>
#endif

struct Layer {
    int in, out, stride, pad, pool;
    const float *weights, *bias;
};
struct Stage {
    int side, mode, count;
    float threshold;
    const Layer *layers;
};

static uint64_t energy_nj() {
#if defined(__APPLE__) && defined(RUSAGE_INFO_V6)
    rusage_info_v6 r{};
    if (proc_pid_rusage(getpid(), RUSAGE_INFO_V6, (rusage_info_t *)&r) == 0)
        return r.ri_energy_nj;
#endif
    return 0;
}

// Center crop on a 28 or 14 pixel grid. Mode 1 averages each 2x2 square.
static void prepare(const uint8_t *image, const Stage &s, float *x) {
    const int step = s.mode == 0 ? 1 : 2;
    const int offset = (28 - step * s.side) / 2;
    image += 29 * offset;
    for (int i = 0; i < s.side; i++, image += step * 28) {
        for (int j = 0; j < s.side; j++) {
            const auto *p = image + step * j;
            if (s.mode == 1) {
                *x++ = (p[0] + p[1] + p[28] + p[29]) * (1.f / 1020);
            } else if (s.mode == 2) {
                *x++ = std::max({p[0], p[1], p[28], p[29]}) * (1.f / 255);
            } else {
                const int k = std::max(0, s.mode - 3);
                *x++ = p[(k / 2) * 28 + k % 2] * (1.f / 255);
            }
        }
    }
}

template<int N>
static void dense(const Layer &layer, const float *x, float *out, bool relu) {
    float a[N];
    std::copy_n(layer.bias, N, a);
    for (int i = 0; i < layer.in; i++) {
        if (x[i] == 0.f) continue;
        const float *w = layer.weights + i * N;
        for (int j = 0; j < N; j++) a[j] += x[i] * w[j];
    }
    for (int j = 0; j < N; j++) out[j] = relu ? std::max(0.f, a[j]) : a[j];
}

// NHWC. Kernels have shape (3, 3, input channels, output channels).
template<int N>
static int convolution(const Layer &l, const float *x, float *out, int side) {
    const int m = (side + 2 * l.pad - 3) / l.stride + 1;
    for (int i = 0; i < m; i++) {
        const int row = i * l.stride - l.pad;
        for (int j = 0; j < m; j++) {
            const int col = j * l.stride - l.pad;
            float a[N];
            std::copy_n(l.bias, N, a);
            for (int dy = std::max(0, -row); dy < std::min(3, side - row); dy++) {
                const int start = std::max(0, -col);
                const int width = (std::min(3, side - col) - start) * l.in;
                const float *v = x + ((row + dy) * side + col + start) * l.in;
                const float *w = l.weights + (dy * 3 + start) * l.in * N;
                for (int k = 0; k < width; k++) {
                    if (v[k] == 0.f) continue;
                    for (int c = 0; c < N; c++) a[c] += v[k] * w[k*N+c];
                }
            }
            for (int c = 0; c < N; c++) out[(i*m+j)*N+c] = std::max(0.f, a[c]);
        }
    }
    if (!l.pool) return m;
    for (int i = 0; i < m/2; i++) {
        for (int j = 0; j < m/2; j++) {
            const float *p = out + (i*m+j)*2*N;
            for (int c = 0; c < N; c++) {
                out[(i*(m/2)+j)*N+c] =
                    std::max({p[c], p[c+N], p[c+m*N], p[c+(m+1)*N]});
            }
        }
    }
    return m / 2;
}

static const float *forward(const Stage &s, const uint8_t *image, float *x, float *y) {
    prepare(image, s, x);
    int side = s.side;
    for (int i = 0; i < s.count; i++) {
        const auto &l = s.layers[i];
        if (l.stride) {
            switch (l.out) {
#define CONV(N) case N: side = convolution<N>(l, x, y, side); break
                CONV(4); CONV(8); CONV(12); CONV(16); CONV(24); CONV(32); CONV(64);
#undef CONV
            default: return nullptr;
            }
        } else {
            switch (l.out) {
#define DENSE(N) case N: dense<N>(l, x, y, i+1<s.count); break
                DENSE(10); DENSE(16); DENSE(24); DENSE(32); DENSE(40); DENSE(48);
                DENSE(64); DENSE(80); DENSE(96); DENSE(128); DENSE(160);
#undef DENSE
            default: return nullptr;
            }
        }
        std::swap(x, y);
    }
    return x;
}

// Timed region includes preprocessing, all requested stages, the decision and stores.
// Return a negative status for unsupported kernels, zero energy if unavailable.
extern "C" int run(const Stage *stages, int count, const uint8_t *images, int n,
                   int repeats, uint8_t *labels, uint8_t *exits, double *stats) {
    alignas(64) float a[16384], b[16384];
    const auto energy = energy_nj();
    const auto start = std::chrono::steady_clock::now();
    for (int r = 0; r < repeats; r++) {
        for (int i = 0; i < n; i++) {
            for (int s = 0; s < count; s++) {
                const float *z = forward(stages[s], images + i * 784, a, b);
                if (!z) return -1;
                int top = 0;
                float second = std::numeric_limits<float>::lowest();
                for (int j = 1; j < 10; j++) {
                    if (z[j] > z[top]) {
                        second = z[top];
                        top = j;
                    } else {
                        second = std::max(second, z[j]);
                    }
                }
                if (s + 1 == count || z[top] - second >= stages[s].threshold) {
                    labels[i] = top;
                    exits[i] = s;
                    break;
                }
            }
        }
    }
    const auto elapsed = std::chrono::steady_clock::now() - start;
    const auto end = energy_nj();
    const double total = double(n) * repeats;
    stats[0] = energy && end > energy ? (end - energy) / (1000. * total) : 0.;
    stats[1] = std::chrono::duration<double, std::micro>(elapsed).count() / total;
    return 0;
}
