"""Son dokunuş: güneş çevresinde hafif ışık taşması, sıcak ışık / soğuk gölge, kenar karartma. python isle.py son.png cikti.png"""
import sys, numpy as np
from PIL import Image, ImageFilter
a = Image.open(sys.argv[1]).convert('RGB'); x = np.asarray(a, np.float32)/255; h, w, _ = x.shape
p = np.clip(x-.72, 0, 1)/.28; b = sum(np.asarray(Image.fromarray((p*255).astype('uint8')).filter(ImageFilter.GaussianBlur(w*s)), np.float32)/255*k for s, k in ((.006, .5), (.03, .35), (.08, .3)))
x = 1-(1-x)*(1-b*np.array([.30, .22, .14])); l = x.mean(-1, keepdims=True)
x = x*(1+(l-.45)*np.array([.10, .02, -.10])); x = np.clip(x, 0, 1); x = x+.10*(x*x*(3-2*x)-x)*1.6
Y, X = np.mgrid[0:h, 0:w]; r = np.hypot((X/w-.5)*1.0, (Y/h-.5)*.8); x *= (1-.34*np.clip((r-.32)/.32, 0, 1)**1.6)[..., None]
x += np.random.default_rng(1).normal(0, .006, (h, w, 1)); Image.fromarray((np.clip(x, 0, 1)*255+.5).astype('uint8')).save(sys.argv[2])
