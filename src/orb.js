// The sphere: a big glowing circle with a dotted globe inside and a waveform through the middle.
// The colours and the pace follow her mood (src/mood.js). level = her voice, mic = your voice, think = working, wake = awake, calm = reduced motion.
const VS = `attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}`;
const FS = `precision highp float;
uniform vec2 res;uniform float t,level,mic,think,wake,calm;uniform vec3 c1,c2,c3;
vec4 pm(vec4 x){return mod(((x*34.)+1.)*x,289.);}
float sn(vec3 v){const vec2 C=vec2(1./6.,1./3.);vec3 i=floor(v+dot(v,C.yyy)),x0=v-i+dot(i,C.xxx);
vec3 g=step(x0.yzx,x0.xyz),l=1.-g,i1=min(g,l.zxy),i2=max(g,l.zxy);vec3 x1=x0-i1+C.xxx,x2=x0-i2+C.yyy,x3=x0-.5;i=mod(i,289.);
vec4 p=pm(pm(pm(i.z+vec4(0.,i1.z,i2.z,1.))+i.y+vec4(0.,i1.y,i2.y,1.))+i.x+vec4(0.,i1.x,i2.x,1.));
vec4 j=p-49.*floor(p/49.),x_=floor(j/7.),y_=floor(j-7.*x_),x=(x_*2.+.5)/7.-1.,y=(y_*2.+.5)/7.-1.,h=1.-abs(x)-abs(y);
vec4 b0=vec4(x.xy,y.xy),b1=vec4(x.zw,y.zw),s0=floor(b0)*2.+1.,s1=floor(b1)*2.+1.,sh=-step(h,vec4(0.));
vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy,a1=b1.xzyw+s1.xzyw*sh.zzww;vec3 g0=vec3(a0.xy,h.x),g1=vec3(a0.zw,h.y),g2=vec3(a1.xy,h.z),g3=vec3(a1.zw,h.w);
vec4 n=1.79284291400159-.85373472095314*vec4(dot(g0,g0),dot(g1,g1),dot(g2,g2),dot(g3,g3));g0*=n.x;g1*=n.y;g2*=n.z;g3*=n.w;
vec4 m=max(.6-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.);m*=m;return 42.*dot(m*m,vec4(dot(g0,x0),dot(g1,x1),dot(g2,x2),dot(g3,x3)));}
float wave(float x,float amp,float env){
 return amp*env*(sin(x*34.-t*5.5)*.55+sin(x*57.+t*8.)*.25+sn(vec3(x*7.,t*1.3,1.))*.95+sn(vec3(x*15.,t*2.1,7.))*.35);}
void main(){
 vec2 p=(gl_FragCoord.xy-.5*res)/min(res.x,res.y);p.y-=.165;
 float d=length(p);float R=.262;
 float glow=mix(.25,1.,wake);
 vec3 col=mix(vec3(.02,.03,.06),vec3(.03,.07,.14),smoothstep(.9,0.,d))*(.7+.3*wake);
 // the dotted globe
 float q=d/R;
 if(q<1.){
  float z=sqrt(1.-q*q);vec3 s=vec3(p/R,z);
  float a=t*.12*calm;mat2 ro=mat2(cos(a),-sin(a),sin(a),cos(a));s.xz=ro*s.xz;
  float lat=asin(clamp(s.y,-1.,1.)),lon=atan(s.x,s.z);
  vec2 g=vec2(lon*10.5,lat*10.5);vec2 cell=fract(g)-.5;
  float dotm=1.-smoothstep(.07,.17,length(cell)*vec2(cos(lat),1.).x+length(cell)*.3);
  float land=smoothstep(-.05,.3,sn(vec3(s*1.25+vec3(9.,2.,4.))));
  float dots=dotm*(.16+.84*land)*pow(z,.6);
  col+=mix(c1,c2,land*.6)*dots*(.55+.45*wake)*glow*.9;
  col+=c1*(.06+.05*wake)*pow(z,2.)*glow;                 // soft blue body
  col+=c2*pow(1.-z,3.)*.45*glow;                          // bright edge inside
 }
 // the rim and its halo
 float rim=exp(-abs(d-R)*110.)*(.9+.4*level);
 float halo=exp(-max(d-R,0.)*7.5)*(.28+.5*level+.25*mic)*step(R,d);
 col+=c2*rim*glow*1.3+mix(c1,c2,.5)*halo*glow;
 // the waveform
 float env=exp(-p.x*p.x*20.);
 float amp=(.012+.12*level+.08*mic)*calm;
 float w1=wave(p.x,amp,env),w2=wave(p.x+.3,amp*.6,env)*.8;
 float core=exp(-abs(p.y-w1)*240.)+exp(-abs(p.y-w2)*300.)*.6;
 float fill=smoothstep(abs(w1)+.003,max(abs(w1)-.012,0.),abs(p.y))*step(0.,p.y*w1);
 float base=exp(-abs(p.y)*320.)*.3*exp(-abs(p.x)*2.2);
 float pulse=exp(-pow((p.x-(fract(t*.35)*1.8-.9))*9.,2.))*think*exp(-abs(p.y)*200.);
 vec3 wc=mix(c2,vec3(1.),.35*core+.5*mic);
 col+=wc*core*glow*(.8+.6*wake)+c1*fill*.38*glow+c2*base*glow+c2*pulse*.9;
 col*=mix(.55,1.,wake);
 float gr=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453);
 col+=(gr-.5)/170.;gl_FragColor=vec4(col,1.);}`;
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
export function createOrb(canvas) {
  const gl = canvas.getContext('webgl', { antialias: false, powerPreference: 'high-performance' });
  if (!gl) return { target: {}, palette() {}, energy() {} };
  const pr = gl.createProgram();
  for (const [k, s] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) {
    const o = gl.createShader(k); gl.shaderSource(o, s); gl.compileShader(o);
    if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(o));
    gl.attachShader(pr, o);
  }
  gl.linkProgram(pr); gl.useProgram(pr);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.bindAttribLocation(pr, 0, 'a'); gl.vertexAttribPointer(gl.getAttribLocation(pr, 'a'), 2, gl.FLOAT, false, 0, 0);
  const u = (n) => gl.getUniformLocation(pr, n), U = Object.fromEntries(['res', 't', 'level', 'mic', 'think', 'wake', 'calm', 'c1', 'c2', 'c3'].map((n) => [n, u(n)]));
  const target = { level: 0, mic: 0, think: 0, wake: 0 }, now = { ...target };
  let want = [[.2, .5, 1], [.35, .95, 1], [.1, .2, .8]], cols = want.map((c) => [...c]), t = 0, last = performance.now(), energy = 1, wantEnergy = 1;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const size = () => { const k = Math.min(devicePixelRatio, 1.25); canvas.width = innerWidth * k; canvas.height = innerHeight * k; gl.viewport(0, 0, canvas.width, canvas.height); };
  addEventListener('resize', size); size();
  (function frame(ms) {
    const dt = Math.min((ms - last) / 1000 || 0, .1); last = ms;
    const ease = (k, up, down) => { now[k] += (target[k] - now[k]) * (1 - Math.exp(-dt * (target[k] > now[k] ? up : down))); };
    ease('level', 26, 10); ease('mic', 18, 6); ease('think', 6, 4); ease('wake', 2, 2);
    cols.forEach((c, i) => c.forEach((_, j) => { c[j] += (want[i][j] - c[j]) * (1 - Math.exp(-dt * 3)); }));
    energy += (wantEnergy - energy) * (1 - Math.exp(-dt * 3));
    t += dt * (still.matches ? .12 : (.6 + now.level * 1.2 + now.think * .6) * energy);
    gl.uniform2f(U.res, canvas.width, canvas.height); gl.uniform1f(U.t, t); gl.uniform1f(U.calm, still.matches ? .2 : 1);
    for (const k of ['level', 'mic', 'think', 'wake']) gl.uniform1f(U[k], k === 'level' ? now.level * Math.min(1.3, .4 + .6 * energy) : now[k]);
    cols.forEach((c, i) => gl.uniform3fv(U['c' + (i + 1)], c));
    gl.drawArrays(gl.TRIANGLES, 0, 3); requestAnimationFrame(frame);
  })(last);
  return { target, palette: (hex) => { want = hex.map(rgb); }, energy: (v) => { wantEnergy = v; } };
}
