"""Deterministic synthetic validation. Outputs actual errors, not tuned peaks."""
import csv
import json
import sys
from pathlib import Path
import cv2
import numpy as np
from analyze import harmonic

def main(folder):
    out=Path(folder); out.mkdir(parents=True,exist_ok=True)
    rng=np.random.default_rng(20261203);size=192
    base=cv2.GaussianBlur(rng.normal(125,40,(size,size)).astype(np.float32),(0,0),1.2)
    # Add corners and varied spatial structure, stay clear of clipped intensities.
    for x,y in [(40,40),(120,60),(70,140),(140,140)]:
        cv2.rectangle(base,(x,y),(x+18,y+18),210,2)
    base=np.clip(base,0,255).astype(np.uint8)
    known=[(.15,-.25),(.37,.42),(-.65,.18),(1.2,-1.7),(3.1,2.4)]
    results={k:[] for k in ['klt','phase','ecc','template']}
    for dx,dy in known:
        moving=cv2.warpAffine(base,np.float32([[1,0,dx],[0,1,dy]]),(size,size),flags=cv2.INTER_CUBIC,borderMode=cv2.BORDER_REFLECT)
        points=cv2.goodFeaturesToTrack(base,100,.01,8)
        nxt,status,_=cv2.calcOpticalFlowPyrLK(base,moving,points,None,winSize=(25,25),maxLevel=3,
              criteria=(cv2.TERM_CRITERIA_EPS|cv2.TERM_CRITERIA_COUNT,50,.0001))
        est=np.median((nxt-points).reshape(-1,2)[status.ravel()==1],axis=0)
        results['klt'].append(float(np.linalg.norm(est-[dx,dy])))
        est,quality=cv2.phaseCorrelate(base.astype(np.float32),moving.astype(np.float32),cv2.createHanningWindow((size,size),cv2.CV_32F))
        results['phase'].append(float(np.linalg.norm(np.array(est)-[dx,dy])))
        warp=np.eye(2,3,dtype=np.float32)
        try:
            quality,warp=cv2.findTransformECC(base,moving,warp,cv2.MOTION_TRANSLATION,
                       (cv2.TERM_CRITERIA_EPS|cv2.TERM_CRITERIA_COUNT,100,1e-7),None,5)
            results['ecc'].append(float(np.linalg.norm(warp[:,2]-[dx,dy])))
        except cv2.error:results['ecc'].append(None)
        template=base[60:120,60:120];scores=cv2.matchTemplate(moving[40:140,40:140],template,cv2.TM_CCOEFF_NORMED)
        _,_,_,(x,y)=cv2.minMaxLoc(scores)
        def sub(a,b,c):return .5*(a-c)/(a-2*b+c) if abs(a-2*b+c)>1e-12 else 0
        sx=sub(scores[y,x-1],scores[y,x],scores[y,x+1]);sy=sub(scores[y-1,x],scores[y,x],scores[y+1,x])
        results['template'].append(float(np.linalg.norm([x+sx-20-dx,y+sy-20-dy])))
    report={'subpixel_translation_errors_px':results,'tracking_summary':{},'harmonic_cases':{},'sample_rate':1000}
    for method,errors in results.items():
        valid=[x for x in errors if x is not None]
        report['tracking_summary'][method]={'rmse_px':float(np.sqrt(np.mean(np.square(valid)))),'max_error_px':max(valid),'failures':len(errors)-len(valid)}
    fps=1000;t=np.arange(2000)/fps
    cases={'horizontal':(3,0,37,37,0),'vertical':(0,4,43,43,0),'circle':(3,3,31,31,np.pi/2),
           'ellipse':(4,2,47,47,np.pi/2),'lissajous':(3,2,29,43,.4),'subpixel':(.23,.37,61,73,.8),
           'noisy':(3,2,59,59,.65)}
    for name,(ax,ay,fx,fy,phase) in cases.items():
        noise=.07 if name=='noisy' else 0
        x=ax*np.sin(2*np.pi*fx*t)+rng.normal(0,noise,len(t));y=ay*np.sin(2*np.pi*fy*t+phase)+rng.normal(0,noise,len(t))
        mx,my=harmonic(t,x,fx),harmonic(t,y,fy)
        report['harmonic_cases'][name]={'x_amplitude_error_px':abs(mx['amplitude']-ax),'y_amplitude_error_px':abs(my['amplitude']-ay),
                                      'y_phase_error_deg':abs(((my['phase']-np.degrees(phase)+180)%360)-180) if ay else None}
    fs=np.arange(30,241,15);H=20+55*np.exp(-((fs-110)/32)**2);estimates=[]
    for f,h in zip(fs,H):
        signal=.1*h*np.sin(2*np.pi*f*t+.4)+rng.normal(0,.04,len(t));estimates.append(harmonic(t,signal,float(f))['amplitude']/.1)
    target=min(estimates);K=target/np.array(estimates)
    # Independent noisy repeat with the known plant, not H_est*K as a pretend measurement.
    corrected=[]
    for f,h,k in zip(fs,H,K):
        signal=.1*k*h*np.sin(2*np.pi*f*t+.4)+rng.normal(0,.04,len(t));corrected.append(harmonic(t,signal,float(f))['amplitude']/.1)
    before=20*np.log10(max(estimates)/min(estimates));after=20*np.log10(max(corrected)/min(corrected))
    report['correction']={'before_ripple_db':float(before),'independent_simulated_repeat_ripple_db':float(after),
                          'max_gain':float(max(K)),'simulation_only':True}
    # Generate a real encoded sequence as a reproducible integration fixture.
    filename=out/'synthetic-circle.avi';writer=cv2.VideoWriter(str(filename),cv2.VideoWriter_fourcc(*'MJPG'),30,(size,size),False)
    truth=[]
    if not writer.isOpened():raise RuntimeError('MJPG encoder unavailable')
    for n in range(240):
        tt=n/240;dx=2*np.sin(2*np.pi*7*tt);dy=1.5*np.cos(2*np.pi*7*tt)
        frame=cv2.warpAffine(base,np.float32([[1,0,dx],[0,1,dy]]),(size,size),flags=cv2.INTER_CUBIC,borderMode=cv2.BORDER_REFLECT)
        writer.write(frame);truth.append(dict(frame=n,t=tt,x=dx,y=dy-1.5,valid=True))
    writer.release()
    with open(out/'ground-truth.csv','w',newline='',encoding='utf-8-sig') as file:
        w=csv.DictWriter(file,fieldnames=['frame','t','x','y','valid']);w.writeheader();w.writerows(truth)
    (out/'validation.json').write_text(json.dumps(report,indent=2),encoding='utf-8')
    assert report['tracking_summary']['klt']['max_error_px']<.2,report
    assert max(r['x_amplitude_error_px'] for r in report['harmonic_cases'].values())<.02,report
    assert after<before/10,report
    print(json.dumps(report,indent=2))

if __name__=='__main__':main(sys.argv[1] if len(sys.argv)>1 else 'validation')
