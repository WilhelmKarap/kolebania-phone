"""Streaming analysis, coordinates and step response. No web server required.
Run python analyze.py --help. All coordinates refer to oriented source pixels.
"""
import argparse
import csv
import json
import logging
from pathlib import Path
import cv2
import numpy as np

logging.basicConfig(level=logging.INFO, format='%(levelname)s: %(message)s')

def harmonic(t, y, f):
    t, y = np.asarray(t), np.asarray(y)
    design = np.column_stack((np.sin(2*np.pi*f*t), np.cos(2*np.pi*f*t), np.ones(len(t))))
    coef, _, rank, _ = np.linalg.lstsq(design, y, rcond=None)
    if rank != 3:
        raise ValueError('Degenerate fit')
    residual = y-design@coef
    energy = np.sum((y-y.mean())**2)
    return dict(amplitude=float(np.hypot(*coef[:2])), phase=float(np.degrees(np.arctan2(coef[1],coef[0]))),
                r2=float(1-np.sum(residual**2)/energy) if energy > 1e-12 else 0)

def orient(frame, rotation):
    return np.rot90(frame, -(rotation//90)).copy() if rotation else frame

def write_csv(path, rows, fields):
    with open(path, 'w', newline='', encoding='utf-8-sig') as file:
        writer=csv.DictWriter(file,fieldnames=fields,extrasaction='ignore'); writer.writeheader(); writer.writerows(rows)

def tracking(args):
    if args.fps <= 0 or args.scale <= 0:
        raise ValueError('fps and scale must be positive')
    cap=cv2.VideoCapture(args.video)
    if not cap.isOpened(): raise ValueError('Cannot open video')
    out=open(args.output, 'w', newline='',encoding='utf-8-sig')
    fields=['frame','t','x','y','dx','dy','speed','confidence','valid','unit','duplicate']
    writer=csv.DictWriter(out,fieldnames=fields); writer.writeheader()
    prev=None; points=None; original=None; cumulative=np.zeros(2); n=0; duplicates=0; lost=False
    meta={'capture_fps':args.fps,'playback_fps':cap.get(cv2.CAP_PROP_FPS), 'rotation':args.rotation,
          'roi':args.roi,'scale':args.scale,'unit':'mm' if args.scale!=1 else 'px',
          'timebase':'frame_index / capture_fps; user must verify no discarded capture frames',
          'method':'Shi–Tomasi + pyramidal Lucas–Kanade, forward/backward check, median displacement',
          'phase_synchronized':False}
    try:
        while True:
            ok,frame=cap.read()
            if not ok: break
            if n<args.start: n+=1; continue
            if args.end is not None and n>args.end: break
            gray=cv2.cvtColor(orient(frame,args.rotation),cv2.COLOR_BGR2GRAY)
            if prev is None:
                if args.roi:
                    x,y,w,h=args.roi
                    if min(x,y)<0 or min(w,h)<8 or x+w>gray.shape[1] or y+h>gray.shape[0]:
                        raise ValueError('ROI is outside frame')
                    mask=np.zeros_like(gray); mask[y:y+h,x:x+w]=255
                else: mask=None
                points=cv2.goodFeaturesToTrack(gray,maxCorners=150,qualityLevel=.02,minDistance=6,mask=mask)
                if points is None or len(points)<6: raise ValueError('ROI needs at least 6 textured corners')
                original=points.copy(); prev=gray
                writer.writerow(dict(frame=n,t=n/args.fps,x=0,y=0,dx=0,dy=0,speed=0,confidence=1,valid=True,unit=meta['unit'],duplicate=False))
                n+=1; continue
            duplicate=bool(np.array_equal(gray,prev)); duplicates+=int(duplicate)
            nxt,status,_=cv2.calcOpticalFlowPyrLK(prev,gray,points,None,winSize=(21,21),maxLevel=3,
                     criteria=(cv2.TERM_CRITERIA_EPS|cv2.TERM_CRITERIA_COUNT,40,.001))
            if nxt is None: raise ValueError('Tracking failed')
            back,backstatus,_=cv2.calcOpticalFlowPyrLK(gray,prev,nxt,None,winSize=(21,21),maxLevel=3)
            valid=(status.ravel()==1)&(backstatus.ravel()==1)&(np.linalg.norm(back-points,axis=2).ravel()<.5)
            delta=(nxt-points).reshape(-1,2)
            if valid.sum()>=6:
                median=np.median(delta[valid],axis=0); distance=np.linalg.norm(delta-median,axis=1)
                valid &= distance<max(.6,float(3*np.median(distance[valid])))
            reliable=bool(valid.sum()>=6 and valid.mean()>=.35)
            row={'frame':n,'t':n/args.fps,'confidence':float(valid.mean()),'valid':reliable,'unit':meta['unit'],'duplicate':duplicate}
            if not reliable:
                # Empty fields are missing data, never zero displacement.
                writer.writerow(row); lost=True; logging.warning('Tracking lost at frame %d; stopping',n); break
            d=np.median(delta[valid],axis=0); cumulative+=d
            row.update(x=float(cumulative[0]*args.scale),y=float(cumulative[1]*args.scale),
                       dx=float(d[0]*args.scale),dy=float(d[1]*args.scale),speed=float(np.linalg.norm(d)*args.fps*args.scale))
            writer.writerow(row); prev=gray; points=nxt[valid].reshape(-1,1,2)
            n+=1
            if n%100==0: logging.info('Processed %d frames',n)
    except KeyboardInterrupt:
        meta['cancelled']=True; logging.warning('Cancelled; partial coordinates saved')
    finally:
        cap.release();out.close();meta.update(processed_until=n,duplicates=duplicates,lost=lost)
        Path(args.output+'.json').write_text(json.dumps(meta,ensure_ascii=False,indent=2),encoding='utf-8')
    logging.info('Saved %s',args.output)

def response(args):
    with open(args.coords,encoding='utf-8-sig') as file: data=list(csv.DictReader(file))
    plan=json.loads(Path(args.plan).read_text(encoding='utf-8-sig'))
    if plan['mode']!='steps': raise ValueError('Only steady step plateaux are accepted; a chirp needs a dynamic system identification method')
    if not 0<=args.settle<1: raise ValueError('settle must be in [0,1)')
    channel=args.channel
    if plan['x']['on'] and plan['y']['on']: raise ValueError('For separate transfer responses use one excited axis per experiment')
    if not plan[channel]['on']: raise ValueError('Selected axis is not excited in plan')
    start,end,step=plan['start'],plan['end'],plan['step']; direction=1 if end>=start else -1
    fs=list(np.arange(start,end+direction*1e-8,direction*step))
    if abs(fs[-1]-end)>1e-7: fs.append(end)
    output=[]; cross=[]
    for rep in range(plan.get('repeats',1)):
        for i,f in enumerate(fs):
            begin=args.offset+(rep*len(fs)+i)*(plan['dwell']+plan['pause'])
            a=begin+max(.02,plan['dwell']*args.settle); b=begin+plan['dwell']-.02
            segment=[r for r in data if a<=float(r['t'])<b]
            if len(segment)<16 or any(r.get('valid','True').lower() in ('false','0') or r['x']=='' or r['y']=='' for r in segment): continue
            t=np.array([float(r['t']) for r in segment]); dt=np.diff(t)
            if np.any(dt<=0) or f>=.5/dt.max() or (t[-1]-t[0])*f<4: continue
            amp=plan[channel]['a']/100
            if plan.get('correction'):
                pts=plan['profile'][channel]
                if not pts or f<pts[0]['f'] or f>pts[-1]['f']: continue
                amp*=float(np.interp(f,[p['f'] for p in pts],[p['k'] for p in pts]))
            amp=min(amp,plan['limit']/100)
            if amp<=0: continue
            fits={ch:harmonic(t,np.array([float(r[ch]) for r in segment]),f) for ch in ['x','y']}
            main=fits[channel]; opposite='y' if channel=='x' else 'x'
            output.append(dict(channel=channel,f=float(f),input=amp,output=main['amplitude'],h=main['amplitude']/amp,
                               valid=main['r2']>=.9,r2=main['r2'],repeat=rep))
            cross.append(dict(f=float(f),input_channel=channel,output_channel=opposite,h=fits[opposite]['amplitude']/amp,r2=fits[opposite]['r2']))
    if not output: raise ValueError('No valid plateaux: check offset, fps, settling time and input plan')
    # Aggregate repeat estimates, excluding unreliable fits.
    aggregate=[]
    for f in sorted(set(r['f'] for r in output)):
        a=[r for r in output if r['f']==f and r['valid']]
        if a:
            row={k:float(np.mean([r[k] for r in a])) for k in ['f','input','output','h','r2']};row.update(channel=channel,valid=True);aggregate.append(row)
    write_csv(args.output,aggregate,['channel','f','input','output','h','valid','r2'])
    write_csv(args.output+'.cross.csv',cross,['f','input_channel','output_channel','h','r2'])
    logging.info('Saved %d frequency estimates; phase omitted without electrical synchronization',len(aggregate))

def compensate(args):
    def read(path):
        with open(path,encoding='utf-8-sig') as f:return list(csv.DictReader(f))
    data,ref=read(args.coords),read(args.reference)
    reference={int(r['frame']):r for r in ref}
    for row in data:
        r=reference.get(int(row['frame']))
        ok=r and r.get('valid','true').lower()=='true' and row.get('valid','true').lower()=='true'
        if ok:
            for ch in ['x','y']:row[ch]=float(row[ch])-float(r[ch])
        else:row.update(x='',y='',valid=False)
    write_csv(args.output,data,['frame','t','x','y','valid'])

def main():
    p=argparse.ArgumentParser(description=__doc__);sub=p.add_subparsers(dest='command',required=True)
    t=sub.add_parser('track');t.add_argument('video');t.add_argument('--fps',type=float,required=True,help='actual capture fps, not slow motion playback fps')
    t.add_argument('--roi',nargs=4,type=int,metavar=('X','Y','W','H'));t.add_argument('--rotation',type=int,choices=[0,90,180,270],default=0)
    t.add_argument('--scale',type=float,default=1,help='mm per pixel, default pixels');t.add_argument('--start',type=int,default=0);t.add_argument('--end',type=int)
    t.add_argument('--output',default='coordinates.csv');t.set_defaults(func=tracking)
    r=sub.add_parser('response');r.add_argument('coords');r.add_argument('plan');r.add_argument('--channel',choices=['x','y'],required=True)
    r.add_argument('--offset',type=float,default=0,help='actual video time of test start, seconds');r.add_argument('--settle',type=float,default=.4)
    r.add_argument('--output',default='response.csv');r.set_defaults(func=response)
    c=sub.add_parser('compensate');c.add_argument('coords');c.add_argument('reference');c.add_argument('--output',default='compensated.csv');c.set_defaults(func=compensate)
    args=p.parse_args()
    try:args.func(args)
    except Exception:logging.exception('Analysis failed');raise SystemExit(1)

if __name__=='__main__':main()
