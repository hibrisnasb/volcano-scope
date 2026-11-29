// WebGL2 shaders as strings. COMMON (terrain position + shockwaves) and SHADE (colour + every sound effect) are
// shared by the line, ground and finishing programs.
const COMMON = `
uniform mat4 VP; uniform vec2 gs, gc, SM; uniform float zb, zs; uniform vec4 W[4];
// shockwaves. W: x front, y lift (m), z width, w glow. z<0: the front is a HEIGHT (m) that runs down the mountain along
// the contours (follows the surface); z>0: the front is a radius (grid cells) spreading as a ring from the summit
vec2 rip(vec2 g,float h){ float d=0., k=0.;
  for(int i=0;i<4;i++){ float x= W[i].z<0. ? (h-W[i].x)/(-W[i].z) : (length(g-SM)-W[i].x)/W[i].z, e=exp(-x*x); d+=W[i].y*e; k+=W[i].w*e; }
  return vec2(d,k); }
vec3 world(vec2 g,float h){ return vec3((g.x-gc.x)*gs.x,(h+rip(g,h).x-zb)*zs,(g.y-gc.y)*gs.y); }`;
// colour schemes, the live spectrum and every sound effect: shared by the lines and the solid surface
const SHADE = `
uniform vec2 rng; uniform float look, spec, P, dir, ghost, fine, flash, amp, spark, sseed, pulseOn; uniform float SP[24];
uniform vec4 FA[6]; uniform vec3 C[9]; uniform float Hs[9]; uniform float edge, hazeN, hazeF, hazeAmt, baseA, fragC;
// the data's square border fades to black, so the mountain floats in darkness instead of sitting on a slab
float edgeF(vec2 g){ vec2 u=g/(2.*gc), m=min(u,1.-u); float e=max(edge,1e-3); return smoothstep(0.,e,m.x)*smoothstep(0.,e*1.6,m.y); }
// atmosphere: things farther from the camera sink into the dark
float haze(float w){ return mix(1.,0.1,smoothstep(hazeN,hazeF,w)*hazeAmt); }
vec3 pal(float h){ h=clamp(h,0.,6300.); vec3 c=C[0];
  for(int i=1;i<9;i++){ float t=clamp((h-Hs[i-1])/(Hs[i]-Hs[i-1]),0.,1.); if(h>=Hs[i-1]) c=mix(C[i-1],C[i],t); } return c; }
vec3 ramp5(float t, vec3 a, vec3 b, vec3 c, vec3 d, vec3 e){ t=clamp(t,0.,1.)*4.;
  if(t<1.) return mix(a,b,t); if(t<2.) return mix(b,c,t-1.); if(t<3.) return mix(c,d,t-2.); return mix(d,e,t-3.); }
float rel(float z){ return clamp((z-rng.x)/max(rng.y-rng.x,1.),0.,1.); }
vec3 baseCol(float z){ float t=rel(z);
  if(look<0.5) return pal(z);
  if(look<1.5) return vec3(mix(0.2,0.8,pow(t,1.25)));
  if(look<2.5) return ramp5(0.1+0.9*t, vec3(.30,.05,.36), vec3(.62,.12,.45), vec3(.9,.3,.28), vec3(.98,.58,.22), vec3(1.,.87,.6));   // Inferno
  return ramp5(t, vec3(.22,.02,.02), vec3(.5,.04,.03), vec3(.78,.1,.05), vec3(.95,.3,.12), vec3(1.,.6,.4));                     // Red light
}
float specAt(float z){ float t=rel(z)*23.; int i=int(floor(t)); return mix(SP[i],SP[min(i+1,23)],fract(t)); }
float h21(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
// how lit the contour level z is right now at grid point g, and its colour
float shade(float z, vec2 g, out vec3 col, out float wm){
  float a= z<=P+0.01 ? baseA : ghost;
  if(fragC<0.999 && z<=P+0.01) a*=step(h21(floor(g/10.)+vec2(z*0.031,z*0.017)),fragC);   // Fragments: partial lines (10-cell pieces read as dashes)
  if(abs(mod(z+0.5,40.)-0.5)>1.) a*=fine;
  float k=(P-z)/40.*dir; wm=0.;
  if(pulseOn>0.5){ if(abs(k)<0.5){ wm=0.85; a=1.; } else if(k>0. && k<4.) wm=0.5*(1.-(k-0.5)/3.5); }
  // effects light the line in the look's OWN colour (brighter, more intense), not toward white; only the pulse goes white
  float fx=0.;
  float sp=specAt(z); a*=mix(1.,0.3+1.4*sp,spec); fx=max(fx,sp*spec*0.45);
  float wave=rip(g,z).y; fx=max(fx,wave*0.9); a=max(a,min(1.,wave*1.3));             // shockwave crest
  float ar=0.; for(int i=0;i<6;i++){ vec2 d=(g-FA[i].xy)/FA[i].z; ar+=FA[i].w*exp(-dot(d,d)); }
  a=max(a,min(1.,ar*1.25)); fx=max(fx,ar*0.6);                                       // flash areas
  float gl=spark*step(0.94,h21(floor(g/4.)+sseed+z*0.013)); a=max(a,gl); fx=max(fx,gl);  // sparkle
  a=max(a,flash); fx=max(fx,flash*0.6);                                              // full flash: the whole shape at once
  vec3 base=baseCol(z), hot=min(base*(1.+1.7*fx),vec3(1.));
  col=hot+(1.-hot)*min(1.,wm+fx*0.08); if(wm<0.8&&fx<0.3) a*=amp; return min(a,1.)*edgeF(g);
}`;
// lines: one instanced quad per contour segment
const VS = `#version 300 es
in vec2 corner; in vec4 seg; in float z;
uniform vec2 res; uniform float lw;
out vec3 vCol; out float vA, vEdge, vHalf;
${COMMON}
${SHADE}
void main(){
  vec4 c0=VP*vec4(world(seg.xy,z),1.), c1=VP*vec4(world(seg.zw,z),1.);
  vec2 h=res*0.5, s0=c0.xy/c0.w*h, s1=c1.xy/c1.w*h, d=s1-s0; float L=length(d); d= L>1e-4 ? d/L : vec2(1.,0.);
  vec2 n=vec2(-d.y,d.x);
  bool major=abs(mod(z+0.5,200.)-0.5)<1.;
  float w=(major?1.6:0.9)*lw; vHalf=w*0.5;
  float e=corner.y*(vHalf+1.); vEdge=e;
  vec4 c=mix(c0,c1,corner.x); c.xy+=(d*(corner.x*2.-1.)*vHalf+n*e)/h*c.w; gl_Position=c;
  float wm; vA=shade(z,(seg.xy+seg.zw)*0.5,vCol,wm)*haze(c.w);
}`;
const FS = `#version 300 es
precision mediump float;
in vec3 vCol; in float vA, vEdge, vHalf; out vec4 o;
void main(){ float aa=clamp(vHalf+0.5-abs(vEdge),0.,1.); o=vec4(vCol*vA*aa,1.); }`;
// ground: a copy of the terrain 70 m below the lines. Lines mode: pure black occluder.
// Solid mode: the surface has no paint of its own; it is lit by the glowing contour lines (light pools around each lit level)
// and by the pulse, which acts as a moving light. A dim key light keeps the form readable, like a face lit by one red lamp.
const GVS = `#version 300 es
in vec2 ij; in float hgt; uniform float drop; out float vH, vDep; out vec2 vG; out vec3 vW;
${COMMON}
void main(){ vec3 p=world(ij,hgt); p.y-=drop; vH=hgt; vG=ij; vW=p; gl_Position=VP*vec4(p,1.); vDep=gl_Position.w; }`;
const GFS = `#version 300 es
precision highp float; in float vH, vDep; in vec2 vG; in vec3 vW;
uniform float solid, lstep; out vec4 o;
${COMMON}
${SHADE}
void main(){
  vec3 g=vec3(0.);
  if(solid>0.001){
    vec3 n=normalize(cross(dFdx(vW),dFdy(vW))); if(n.y<0.) n=-n;
    vec3 key=normalize(vec3(-0.55,0.7,0.45));
    float ndl=dot(n,key), wrap=clamp((ndl+0.35)/1.35,0.,1.), rimL=pow(1.-clamp(n.y,0.,1.),2.);
    float zl=floor(vH/lstep+0.5)*lstep, dm=abs(vH-zl);
    vec3 lc; float wm; float ea=shade(zl,vG,lc,wm);                      // the nearest line: is it lit, and in what colour
    float pool=0.14+0.4*exp(-dm/12.);                                    // soft light pooled around each glowing line
    float lit=0.08+0.92*pow(wrap,1.7);                                    // one-sided key: the far side falls into shadow
    float pl=exp(-abs(vH-P)/80.)*step(P,1e8)*pulseOn;                             // the pulse as a moving light
    vec3 pc=baseCol(P)+(1.-baseCol(P))*0.4;
    vec3 c=lc*ea*pool*lit + pc*pl*lit*0.5 + baseCol(vH)*ea*0.07*rimL;
    g=c*solid*haze(vDep);
  }
  o=vec4(g,1.);
}`;
// finishing pass: glow from the scene's mip levels, soft focus, lifted blacks, grain, vignette
const PVS = `#version 300 es
out vec2 uv; void main(){ vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.); uv=p*0.5+0.5; gl_Position=vec4(p,0.,1.); }`;
const PFS = `#version 300 es
precision highp float; in vec2 uv; out vec4 o;
uniform sampler2D S; uniform vec2 res; uniform float time, glow, grain, soft, lift, vig; uniform vec3 bgA, bgB, halo;
float hash(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
void main(){
  vec3 c=texture(S,uv).rgb, b1=textureLod(S,uv,2.).rgb, b2=textureLod(S,uv,3.5).rgb, b3=textureLod(S,uv,5.).rgb;
  c=mix(c,b1*1.6,soft*0.5);
  float L0=max(c.r,max(c.g,c.b));
  c+=(b1*0.6+b2*0.9+b3*0.8)*glow;
  c+=halo*dot(b3*1.2+textureLod(S,uv,6.5).rgb*1.6,vec3(0.333))*(1.-clamp(L0*2.,0.,1.));   // coloured glow around the mountain's shape, not on it
  c=c*(1.-lift)+lift;
  c+=mix(bgA,bgB,clamp(uv.x*0.8+0.2*(1.-uv.y),0.,1.))*(1.-clamp(max(c.r,max(c.g,c.b))*2.5,0.,1.));
  c+=(hash(floor(uv*res)+fract(time)*vec2(37.1,91.7))-0.5)*grain;
  float d=length((uv-0.5)*vec2(1.,0.62)); c*=1.-vig*smoothstep(0.3,0.75,d);
  vec3 kn=max(c-0.75,0.); c=min(c,0.75)+kn/(1.+kn*4.);   // soft highlight roll-off instead of clipping
  o=vec4(c,1.);
}`;
