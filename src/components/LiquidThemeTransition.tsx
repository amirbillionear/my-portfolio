import { useEffect } from 'react';
import { flushSync } from 'react-dom';
import type { ThemeMode } from '../data/theme';

export interface LiquidTransitionJob {
  id: number;
  target: ThemeMode;
}

interface LiquidThemeTransitionProps {
  job: LiquidTransitionJob | null;
  onCommitTheme: (target: ThemeMode) => void;
  onDone: () => void;
}

  function paintPath(t: number){
    const w=innerWidth,h=innerHeight;
    const count=Math.max(5,Math.round(w/108)), dx=w/count;
    const y=-30+(h+60)*t;
    const edge=(i:number)=>y+Math.sin(i*3.1+1.4)*Math.sin(Math.PI*t)*21;
    let path='M-2 -2 V'+edge(0);
    for(let i=0;i<count;i++){
      const x=i*dx, mid=x+dx*.5;
      const r=dx*(.105+.052*Math.sin(7.5*i));
      const length=(.09+.22*(.5+.5*Math.sin(i*4.9+1)))*h*Math.sin(Math.PI*t);
      const tip=y+length;
      const shoulder=Math.min(36,length*.46);
      const cap=Math.min(r,length*.45);
      path+=' C '+(x+dx*.31)+' '+edge(i)+' '+(mid-r)+' '+y+' '+(mid-r)+' '+(y+shoulder)
        +' L '+(mid-r)+' '+(tip-cap)
        +' C '+(mid-r)+' '+(tip+cap*.36)+' '+(mid+r)+' '+(tip+cap*.36)+' '+(mid+r)+' '+(tip-cap)
        +' L '+(mid+r)+' '+(y+shoulder)
        +' C '+(mid+r)+' '+y+' '+(x+dx*.69)+' '+edge(i+1)+' '+(x+dx)+' '+edge(i+1);
    }
    return path+' H'+(w+2)+' V-2 Z';
  }
  async function pour(mode: ThemeMode,applyTheme:(mode:ThemeMode)=>void){

    if(document.startViewTransition && CSS.supports('clip-path','path("M0 0 L1 1 Z")') && 'pseudoElement' in KeyframeEffect.prototype){
      const transition=document.startViewTransition(()=>flushSync(()=>applyTheme(mode)));
      await transition.ready;
      const frames=Array.from({length:31},(_,i)=>({clipPath:'path("'+paintPath(i/30)+'")'}));
      document.documentElement.animate(frames,{duration:1160,easing:'cubic-bezier(.42,.05,.33,1)',pseudoElement:'::view-transition-new(root)',fill:'both'});
      await transition.finished;
      return;
    }
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    const path=document.createElementNS(svg.namespaceURI,'path');
    svg.style.cssText='position:fixed;inset:0;width:100%;height:100%;z-index:9990;pointer-events:none';
    path.setAttribute('fill',mode==='light'?'#fcfbf8':'#080910');
    svg.append(path);
    document.body.append(svg);
    const start=performance.now();
    await new Promise<void>(resolve=>requestAnimationFrame(function tick(now){
      const t=Math.min(1,(now-start)/930);
      path.setAttribute('d',paintPath(t));
      if(t<1) requestAnimationFrame(tick); else resolve();
    }));
    applyTheme(mode);
    await svg.animate({opacity:[1,0]},260).finished;
    svg.remove();
  }

export function LiquidThemeTransition({ job, onCommitTheme, onDone }: LiquidThemeTransitionProps) {
  useEffect(() => {
    if (!job) return;
    void pour(job.target, onCommitTheme).catch(() => onCommitTheme(job.target)).finally(onDone);
  }, [job, onCommitTheme, onDone]);
  return null;
}
