// A small perspective renderer for the harbor and the short result view.
// It receives a public result and a spoken coordinate only. Never give it a
// fleet, a ship ID, orientation or placement data. Hit sections are identical.
const OceanView = (() => {
    'use strict';
    const pi = Math.PI;
    const hero = document.getElementById('harbor');
    const viewer = document.getElementById('shotCamera');
    const shot = document.getElementById('shotView');
    const skip = document.getElementById('skipShot');
    let active = null;
    let raf = 0;
    const mix = (a,b,t) => a+(b-a)*t;
    const clamp = t=>Math.min(1,Math.max(0,t));
    const noise = i => (Math.sin(i*933.525)*1451.23%1+1)%1;

    function scene(canvas, mode) {
        const g=canvas.getContext('2d',{alpha:false});
        if (!g) return null;
        const ratio = canvas.clientWidth / Math.max(1,canvas.clientHeight);
        const w = canvas.width = Math.round(Math.min(1600,Math.sqrt(1300000*ratio)));
        const h = canvas.height = Math.round(w / ratio);
        const menu=mode==='menu', miss=mode==='miss', hit=mode==='hit';
        const unit=Math.min(w/1.55,h);
        const center=menu&&ratio>1 ? w*.67 : w*.5;
        const horizon=h*(menu ? .33 : .3);
        const focal=Math.min(w*(menu ? .82 : 1.12),h*1.78);
        const distance=menu?22:19;
        const seaLevel=h*(menu ? .65 : .625);
        const eye=(seaLevel-horizon)*distance/focal;
        const angle=hit ? 0 : .56;
        const cos=Math.cos(angle),sin=Math.sin(angle);
        function gradient(y,dy,colors) {
            const grad=g.createLinearGradient(0,y,0,y+dy);
            colors.forEach((stop,i)=>grad.addColorStop(i/(colors.length-1),stop));
            return grad;
        }
        function polygon(points,fill,stroke,width=1) {
            g.beginPath();
            for(const [x,y] of points)g.lineTo(x,y);
            g.closePath();
            if(fill){g.fillStyle=fill;g.fill()}
            if(stroke){g.lineWidth=width;g.strokeStyle=stroke;g.stroke()}
        }
        function oval(x,y,a,b,color,stroke,width=1) {
            g.beginPath();g.ellipse(x,y,a,b,0,0,pi*2);
            if(color){g.fillStyle=color;g.fill()}
            if(stroke){g.lineWidth=width;g.strokeStyle=stroke;g.stroke()}
        }
        function mist(x,y,size,inner,outer) {
            const grad=g.createRadialGradient(x,y,0,x,y,size);
            grad.addColorStop(0,inner);grad.addColorStop(1,outer);
            oval(x,y,size,size,grad);
        }
        function line(a,b,color,width=1) {
            g.beginPath();g.moveTo(...a);g.lineTo(...b);g.strokeStyle=color;g.lineWidth=width;g.stroke();
        }
        function backdrop() {
            g.fillStyle=gradient(0,horizon,['#104260','#3d91a1','#ffa369','#ffdf93']);
            g.fillRect(0,0,w,horizon+2);
            const sunset = w*(menu ? .86 : .74);
            mist(sunset,horizon*.78,unit*.3,'#fffbe9','#ffd05f00');
            oval(sunset,horizon*.74,unit*.075,unit*.075,'#fff6c7');
            for(let i=0;i<23;i++) {
                const x=noise(i*11)*w, y=horizon*noise(i+13)*.86, len=noise(i+8)*w*.16;
                polygon([[x,y],[x+len*.28,y-7],[x+len,y],[x+len*.75,y+3]],'#fff5cc52');
            }
            for(let k=0;k<2;k++) {
                const coast=[[0,horizon+3]];
                for(let i=0;i<=60;i++) {
                    const level=.28*(Math.sin(.42*i+k)+1)+.47*noise(31*i+40*k);
                    coast.push([w*i/60,horizon-horizon*(.43-.18*k)*level*Math.abs(i-45)/45]);
                }
                coast.push([w,horizon+3]);
                polygon(coast,k?'#1f5567':'#62727d');
            }
            g.fillStyle=gradient(horizon,h-horizon,['#4babaf','#0c6981','#054365','#052a46']);
            g.fillRect(0,horizon,w,h-horizon);
            // Receding facets, glints and the sun's reflection on the water.
            const prev=[];
            for(let r=0;r<29;r++){
                const t=r/27;
                const row=[];
                for(let c=-1;c<=39;c++){
                    const x=w*(c+noise(r*31+c)*.8)/38;
                    const y=horizon+(h-horizon)*t*t*(1+.05*noise(r*7+c*33));
                    row.push([x,y]);
                    if(r&&c>=0){
                        const shade=noise(r*211+c);
                        const reflected=Math.abs(x-sunset)<unit*(.04+t*.21)*shade;
                        polygon([prev[c],prev[c+1],[x,y]], reflected?'#ffdc8f98':shade>.55?'#7febe32e':'#002d512b');
                        if(shade>.7)line(prev[c],[x,y],reflected?'#fffacc':'#7df5ea55',1+t*1.6);
                    }
                }
                prev.splice(0,prev.length,...row);
            }
        }
        let roll=0,drop=0;
        // Model units. Bow along +X. Camera looks across and down from +Z.
        function project([x,y,z]) {
            const a=x*Math.cos(roll)-y*Math.sin(roll);
            const b=y*Math.cos(roll)+x*Math.sin(roll)-drop;
            const scale=focal/(distance-a*sin-z*cos);
            return [center+(a*cos-z*sin)*scale,horizon+(eye-b)*scale];
        }
        function face(vertices,color,edge) {
            polygon(vertices.map(project),color,edge,1);
        }
        function rail(a,b,color,size=.03){
            line(project(a),project(b),color,Math.max(.8,size*focal/distance));
        }
        function block(x,y,z,dx,dy,dz,colors=['#6e8797','#394e63','#cde0e7']) {
            const a=x-dx/2,b=x+dx/2,d=z-dz/2,e=z+dz/2,t=y+dy;
            face([[a,y,e],[b,y,e],[b,t,e],[a,t,e]],colors[0]);
            face([[b,y,e],[b,y,d],[b,t,d],[b,t,e]],colors[1]);
            face([[a,t,d],[b,t,d],[b,t,e],[a,t,e]],colors[2]);
        }
        function vessel() {
            // Unknown hits get a generic section extending beyond both frame edges.
            if(hit) {
                const span=w*distance/focal*1.3;
                block(0,-.25,0,span,2.28,1.1,['#47607a','#334556','#bfccd3']);
                block(0,0,.56,span,.26,.05,['#bc534b','#99273b','#f58964']);
                block(0,1.8,.56,span,.15,.06);
                for(let i=-30;i<=30;i++) {
                    rail([i,2,.5],[i,2.64,.5],'#263c50',.04);
                    for(const h of [2.35,2.64])rail([i,h,.5],[i+1,h,.5],'#263c50',.026);
                    const [x,y]=project([i,1.32,.56]);
                    oval(x,y,unit*.011,unit*.011,'#112a44','#abc4c9',unit*.004);
                }
                return;
            }
            const hull=[[-7,-.8],[-6,-1.35],[3.2,-1.35],[7.5,0],[3.2,1.35],[-6,1.35],[-7,.8]];
            const edge=(i,t)=>[hull[i][0]*(.9+t*.1),t*(i===3?1.36:1.10),hull[i][1]*(.94+t*.06)];
            for(let i=5;i>=3;i--){
                const band=(a,b,c)=>face([edge(i,a),edge(i+1,a),edge(i+1,b),edge(i,b)],c);
                band(-.14,.14,'#aa4645');band(.14,.24,'#1a3245');
                band(.24,.95,['#213d55','#425d74','#223446'][i-3]);band(.95,1,'#a6bfc2');
            }
            face(hull.map((_,i)=>edge(i,1)),'#7c96a3','#b4d1d4');
            for(let i=-5;i<4;i++) {
                const [x,y]=project([i,.71,1.34]);
                oval(x,y,unit*.005,unit*.005,'#162947','#879eae');
                rail([i,1.1,1.32],[i,1.38,1.32],'#cadce4');
                if(i<3)rail([i,1.37,1.32],[i+1,1.37,1.32],'#cadce4',.02);
            }
            const stripe=['#23394f','#15293a','#476679'];
            const pale=['#9cb1c2','#566f85','#c4d6dd'];
            const light=['#ffbe60','#d77749','#ffeab3'];
            function turret(x,y,d) {
                block(x,y,0,1.2,.45,1.38,stripe);block(x,y+.45,0,1.12,.38,1.24,pale);
                for(const z of [-.28,.28]){
                    rail([x,y+.63,z],[x+1.86*d,y+.9,z],'#172c3c',.14);
                    rail([x,y+.65,z],[x+1.76*d,y+.93,z],'#a1afb6',.07);
                }
            }
            turret(-4.8,1.11,-1);
            block(-.7,1.1,0,7,.47,2.03);
            for(const x of [-3,-1.84]){
                block(x,1.57,0,.72,1.12,.9);
                block(x,2.5,0,.8,.3,.99,stripe);
            }
            block(.25,1.55,0,3.03,.73,1.68,pale);
            block(.12,2.23,0,1.47,.9,1.24);
            block(.12,2.83,0,2.42,.43,1.71,stripe);
            for(let i=-3;i<=3;i++)block(.13+i*.31,2.91,.875,.23,.24,.02,light);
            block(.12,3.26,0,2.6,.1,1.84,pale);
            block(-.21,3.36,0,.68,.43,.62);
            rail([-.21,3.64,0],[-.21,5.15,0],'#254153',.095);
            rail([-1.28,4.19,0],[.86,4.19,0],'#274759',.1);
            rail([-.21,4.75,0],[-2.91,2.16,0],'#365267',.026);
            rail([-.21,4.75,0],[1.92,1.91,0],'#365267',.026);
            face([[-.2,5.12,0],[-1.28,5.26,.09],[-1.15,4.84,0],[-.2,4.67,0]],'#ea5247');
            for(let i=0;i<4;i++)block(-3.4+.86*i,1.61,.99,.72,.37,.36,light);
            turret(2.14,1.58,1);turret(4.21,1.14,1);
            // The hull sinks beneath a level waterline. The drawn view contains no neighboring ships.
        }
        function wake(position) {
            const [x,y]=position;
            for(let i=0;i<30;i++){
                const side=i%2?1:-1;
                const len=unit*(.01+noise(i+40)*.15);
                const n=unit*(.02+noise(i*13)*.35);
                const py=y+unit*noise(i)*.058;
                polygon([[x+side*n,py],[x+side*(n+len),py+6],[x+side*(n*.9),py+7]],'#ddffff81');
            }
        }
        function flight(progress,position) {
            const [x,y]=position;
            const curve=t=>[x+unit*(-.92+.92*t),y-unit*(.52*(1-t)+.34*t*(1-t))];
            for(let i=0;i<37;i++) {
                const t=progress-i*.016;
                if(t<-.12)break;
                const [sx,sy]=curve(t);
                oval(sx,sy,unit*(.013+i*.00056),unit*(.009+i*.00063),'rgba(255,237,206,'+(1-i/37)*.5+')');
            }
            g.save();g.translate(...curve(progress));g.rotate(Math.atan2(.18+.68*progress,.92));
            const s=unit*(.16+ .083*(1-progress));
            g.scale(s,s);
            polygon([[-1,-.06],[-1.64,0],[-1,.06]],'#ffae32');
            polygon([[-1,-.04],[-1.47,0],[-1,.04]],'#fffdde');
            polygon([[-1,-.076],[-.27,-.076],[0,0],[-.27,.076],[-1,.076]],gradient(-.076,.152,['#ffffff','#cfe0e3','#476285']));
            polygon([[0,0],[-.2,-.056],[-.2,.056]],'#ec5a36');
            for(const d of [-1,1]) polygon([[-1,0],[-1.1,d*.18],[-.91,d*.18],[-.64,0]],'#425470');
            g.restore();
        }
        function impact(t,position) {
            const [x,y]=position;
            const power = unit*(mode==='sunk'?1.26:1);
            const smoke=miss?['#b8f2ff','#fff','#b0f1ff']:['#514a54','#373849','#766968'];
            for(let i=0;i<3;i++) {
                const f=(t+i*.17)%1;
                oval(x,y,power*(.035+.34*f),power*(.008+.053*f),null,'rgba(200,255,250,'+(1-f)+')',3);
            }
            for(let i=0;i<45;i++) {
                const a=noise(i*7)-.5;
                const dx=a*t*power*.67;
                const py=power*(.35*t*t-t*(.4+noise(i*13)*.63- Math.abs(a)*.32));
                if(py>0)continue;
                const r=power*(.009+.058*noise(i+214))*Math.min(1,t*4);
                oval(x+dx,y+py,r,r,smoke[i%3]+'ac');
            }
            if(!miss) {
                const f=clamp(t*4)*(1-t*.57);
                mist(x,y-power*.09,power*.37*f,'#ffac2fcf','#ed411e00');
                for(let i=0;i<18;i++) {
                    const r=power*(.05+noise(i)*.069)*f;
                    oval(x+(noise(43*i)-.5)*power*.31*f,y-power*(.03+noise(73*i)*.24)*f,r,r,i%3?'#fc6027':'#ffa330');
                }
                mist(x,y-power*.085*f,power*.18*f,'#fffebe','#fff22400');
            }
            for(let i=0;i<85;i++) {
                const px=x+(noise(i*17)-.5)*power*.94*t;
                const py=y+power*(.39*t*t-t*(.32+noise(i+65)*.75));
                if(py>y) continue;
                const size=power*(.003+.013*noise(i+81))*(1.22-t);
                oval(px,py,size,size,miss?'#ffffff':i%3?'#ffd35c':'#ff7729');
            }
        }
        // Keep the ocean in a shared static frame for the duration of this one shot.
        backdrop();
        const sky = document.createElement('canvas');
        sky.width=w;sky.height=h;
        sky.getContext('2d').drawImage(canvas,0,0);
        return phase=>{
            const t=clamp((phase-.37)/.63);
            const sinking=mode==='sunk'?t*t:0;
            g.drawImage(sky,0,0);
            const target=[center,seaLevel];
            if(!miss){
                g.save();
                if(!hit){
                    const waterline=[];
                    for(let i=-12;i<=13;i++)waterline.push(project([i,0,1.08]));
                    g.beginPath();g.moveTo(0,0);g.lineTo(w,0);g.lineTo(w,waterline.at(-1)[1]);
                    for(const point of waterline.reverse())g.lineTo(...point);
                    g.lineTo(0,waterline.at(-1)[1]);g.closePath();g.clip();
                    oval(center,seaLevel+unit*.03,focal*.31,unit*.05,'#072b47ad');
                }
                roll=-.19*sinking;drop=2.6*sinking;
                vessel();
                roll=drop=0;
                g.restore();
                if(!hit)wake(target);
            }
            if(menu)return;
            if(phase<.37)flight(phase/.37,target);
            else impact(t,target);
        };
    }
    function close() {
        cancelAnimationFrame(raf);
        active=null;
        viewer.hidden=true;
    }
    function show(type,label,side,reduced,ms) {
        close();
        viewer.hidden=false;
        document.getElementById('shotLabel').textContent=(side==='attack'?'Your shot':'Incoming')+' · '+label;
        document.getElementById('shotResult').textContent=({hit:'Direct hit',miss:'Miss',sunk:'Ship sunk'})[type];
        const paint=scene(shot,type);
        if(!paint) { close(); return; }
        const start=performance.now();
        const token=active={};
        function frame(now) {
            if(token!==active)return;
            const phase=(now-start)/ms;
            if(phase>=1){close();return}
            if(!reduced||now===start)paint(reduced ? .74 : phase);
            raf=requestAnimationFrame(frame);
        }
        frame(start);
    }
    function drawMenu(){
        if(hero.clientWidth>0)scene(hero,'menu')?.(0);
    }
    new ResizeObserver(drawMenu).observe(hero);
    skip.addEventListener('click',close);
    window.addEventListener('pagehide',close);
    return {show, close, get token(){return active}};
})();
