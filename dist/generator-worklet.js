import {TravelGenerator} from './travel.js?v=10';
import {Generator,totalTime} from './dsp.js?v=6';
class StereoGenerator extends AudioWorkletProcessor{
 constructor(o){super();this.g=new (o.processorOptions.travel?TravelGenerator:Generator)(o.processorOptions,sampleRate);this.sent=false;this.port.onmessage=e=>this.g.set(e.data);}
 process(i,o){const ch=o[0];if(!ch?.length)return true;for(let j=0;j<ch[0].length;j++){const a=this.g.next();ch[0][j]=a[0];if(ch[1])ch[1][j]=a[1];}const elapsed=this.g.i/sampleRate;
 const tick=this.g.s.boundaries?Math.floor(elapsed*10)/10:Math.floor(elapsed);
 if(this.g.s.travel&&tick!==this.second){
  this.second=tick;this.port.postMessage({seconds:this.second});
 }
 if(elapsed>=(this.g.s.travel?this.g.s.duration:totalTime(this.g.s))&&!this.sent){this.port.postMessage('done');this.sent=true;}return true;}
}registerProcessor('stereo-generator',StereoGenerator);
