"""Run with Python, NumPy, SciPy and scikit-learn. Rebuilds the offline viewer."""
import json
from pathlib import Path
import numpy as np
from sklearn.datasets import load_digits
from sklearn.model_selection import train_test_split
from scipy.ndimage import shift

rng = np.random.default_rng(42)
X,y = load_digits(return_X_y=True)
X,T,y,t = train_test_split(X/16,y,test_size=360,stratify=y,random_state=42)
# Small translations apply only to the training split.
images = X.reshape(-1,8,8)
X = np.vstack([X]+[shift(images,(0,i,j),order=1,mode='grid-constant').reshape(-1,64)
                    for i,j in [(0,.55),(0,-.55),(.35,0),(-.35,0)]])
Y = np.eye(10)[np.tile(y,5)]
params = []
for a,b in [(64,32),(32,16),(16,10)]:
    params.extend([rng.normal(size=(a,b))*np.sqrt(2/a),np.zeros(b)])
W,b,V,c,U,d = params
def forward(x):
    h = np.maximum(0,x@W+b)
    k = np.maximum(0,h@V+c)
    z = k@U+d
    p = np.exp(z-z.max(1,keepdims=True))
    return h,k,p/p.sum(1,keepdims=True)

m = [np.zeros_like(a) for a in params]
v = [a.copy() for a in m]
step = 0
history = []
checkpoints = [U.round(7).tolist()]
for epoch in range(45):
    for idx in np.array_split(rng.permutation(len(X)),90):
        x = X[idx]
        h,k,p = forward(x)
        # Cross-entropy gradient through softmax, then two ReLU layers.
        e = (p-Y[idx])/len(idx)
        f = (e@U.T)*(k>0)
        g = (f@V.T)*(h>0)
        grads = [x.T@g,g.sum(0),h.T@f,f.sum(0),k.T@e,e.sum(0)]
        step += 1
        for i,(a,grad) in enumerate(zip(params,grads)):
            m[i] = .9*m[i]+.1*grad
            v[i] = .999*v[i]+.001*grad**2
            a -= .003*(m[i]/(1-.9**step))/(np.sqrt(v[i]/(1-.999**step))+1e-8)
    checkpoints.append(U.round(7).tolist())
    pred = forward(X)[2]
    history.append([float(-(Y*np.log(pred+1e-15)).sum()/len(X)),float((pred.argmax(1)==Y.argmax(1)).mean())])
for a in params: a[:] = a.round(7)
probs = forward(T)[2]
correct = int((probs.argmax(1)==t).sum())
print(correct,correct/360,history[0],history[-1])
data = dict(checkpoints=checkpoints,weights=[a.tolist() for a in params],samples=(T*16).astype(int).tolist(),labels=t.tolist(),history=history,correct=correct)
if Path('viewer.html').exists():
    Path('Digits.html').write_text(Path('viewer.html').read_text().replace('MODEL_DATA',json.dumps(data,separators=(',',':'))))
else:
    Path('model.json').write_text(json.dumps(data))
