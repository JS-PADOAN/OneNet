// Single-image CPU inference. The Python loader validates shapes and owns the buffers.
#include <algorithm>
#include <chrono>
#include <cstdint>
#include <limits>
#include <cstring>
#ifdef __ARM_FEATURE_DOTPROD
#include <arm_neon.h>
#endif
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
    int block;
    float residual;
    const int8_t *packed;
    const float *scales;
    const int32_t *offsets;
};

enum Block { Independent, DenseExit, ConvExit, RefineExit };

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
    // A final unpaired row or column never participates in max pooling.
    const int used = l.pool ? m - (m % 2) : m;
    for (int i = 0; i < used; i++) {
        const int row = i * l.stride - l.pad;
        for (int j = 0; j < used; j++) {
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

// At an early exit, keep the last hidden layer, the first convolution's
// feature maps and the current logits. The original cascade has no state.
struct State {
    float pooled[196], hidden[160], maps[7*7*12], scores[10];
    uint8_t bytes[196];
    int width;
};

// Round each 2x2 average once. The rest of the backbone can reuse this
// same pooled input on rejection without reading the raw image again.
static void pool_bytes(const uint8_t *image, uint8_t *out) {
    for (int y = 0; y < 14; y++, image += 56, out += 14) {
#ifdef __ARM_FEATURE_DOTPROD
        // Two overlapping vectors stay inside a 28-pixel row.
        for (int x : {0, 6}) {
            const auto *p = image + 2*x;
            auto sum = vpadalq_u8(vpaddlq_u8(vld1q_u8(p)), vld1q_u8(p+28));
            vst1_u8(out+x, vrshrn_n_u16(sum, 2));
        }
#else
        for (int x = 0; x < 14; x++) {
            const auto *p = image + 2*x;
            out[x] = (p[0] + p[1] + p[28] + p[29] + 2) / 4;
        }
#endif
    }
}

// Weights are grouped in four consecutive pixels per output. Accumulate
// exactly in int32, then undo the input shift and rescale each neuron.
template<int N>
static void project(const Stage &s, const uint8_t *pixels, float *out) {
    const auto &l = s.layers[0];
    const int border = (14-s.side)/2;
    uint8_t crop[196];
    for (int i = 0; i < s.side; i++)
        std::memcpy(crop + i*s.side, pixels + 14*(border+i) + border, s.side);
    int32_t sums[N];
#ifdef __ARM_FEATURE_DOTPROD
    int32x4_t acc[N/4];
    for (int j = 0; j < N/4; j++) acc[j] = vld1q_s32(s.offsets + 4*j);
    for (int i = 0; i < l.in; i += 4) {
        uint32_t v;
        std::memcpy(&v, crop + i, 4);
        const auto x = vreinterpretq_s8_u32(vdupq_n_u32(v ^ 0x80808080u));
        for (int j = 0; j < N/4; j++)
            acc[j] = vdotq_s32(acc[j], x, vld1q_s8(s.packed + i*N + 16*j));
    }
    for (int j = 0; j < N/4; j++) vst1q_s32(sums+4*j, acc[j]);
#else
    std::fill_n(sums, N, 0);
    for (int i = 0; i < l.in; i++)
        for (int j = 0; j < N; j++)
            sums[j] += crop[i] * s.packed[(i/4*N+j)*4+i%4];
#endif
    for (int j = 0; j < N; j++)
        out[j] = std::max(0.f, l.bias[j] + s.scales[j]*sums[j]);
}

static float *forward(const Stage &s, const uint8_t *image, float *x, float *y, State &state) {
    int side = s.side;
    if (s.packed) {
        pool_bytes(image, state.bytes);
        switch (s.layers[0].out) {
        case 16: project<16>(s, state.bytes, x); break;
        case 24: project<24>(s, state.bytes, x); break;
        case 32: project<32>(s, state.bytes, x); break;
        case 40: project<40>(s, state.bytes, x); break;
        case 48: project<48>(s, state.bytes, x); break;
        default: return nullptr;
        }
    } else if (s.block == Independent) {
        prepare(image, s, x);
    } else if (s.block == DenseExit) {
        const int border = (14 - side) / 2;
        for (int i = 0; i < side; i++)
            std::copy_n(state.pooled + (border+i)*14 + border, side, x + i*side);
        std::copy_n(state.hidden, state.width, x + side*side);
    } else if (s.block == ConvExit) {
        std::copy_n(state.pooled, 196, x);
    } else {
        std::copy_n(state.maps, 7*7*12, x);
    }
    for (int i = s.packed ? 1 : 0; i < s.count; i++) {
        const auto &l = s.layers[i];
        if (l.stride) {
            switch (l.out) {
#define CONV(N) case N: side = convolution<N>(l, x, y, side); break
                CONV(4); CONV(8); CONV(12); CONV(16); CONV(24); CONV(32); CONV(64);
#undef CONV
            default: return nullptr;
            }
            if (s.block == ConvExit && i == 0) std::copy_n(y, 7*7*12, state.maps);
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
    if (s.block == DenseExit) {
        state.width = s.layers[s.count-1].in;
        std::copy_n(y, state.width, state.hidden);
    } else if (s.block == ConvExit || s.block == RefineExit) {
        for (int j = 0; j < 10; j++) x[j] += s.residual * state.scores[j];
    }
    return x;
}

// Timed region includes preprocessing, all requested stages, the decision and stores.
// Return a negative status for unsupported kernels, zero energy if unavailable.
extern "C" int run(const Stage *stages, int count, const uint8_t *images, int n,
                   int repeats, uint8_t *labels, uint8_t *exits, double *stats) {
    alignas(64) float a[16384], b[16384];
    State state;
    const Stage stem{14, 1, 0, 0, nullptr, Independent, 0, nullptr, nullptr, nullptr};
    const auto energy = energy_nj();
    const auto start = std::chrono::steady_clock::now();
    for (int r = 0; r < repeats; r++) {
        for (int i = 0; i < n; i++) {
            const auto *image = images + i * 784;
            if (stages[0].block == DenseExit) {
                if (!stages[0].packed) prepare(image, stem, state.pooled);
                state.width = 0;
            }
            for (int s = 0; s < count; s++) {
                const float *z = forward(stages[s], image, a, b, state);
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
                if (stages[s].block != Independent) std::copy_n(z, 10, state.scores);
                if (stages[s].packed && stages[s].block == DenseExit)
                    for (int j = 0; j < 196; j++) state.pooled[j] = state.bytes[j] * (1.f/255);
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
