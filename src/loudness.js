// Stereo K-weighted integrated loudness, 400 ms windows at 100 ms hops.
// Filter coefficients follow the BS.1770 shelf and RLB filter, prewarped to
// the actual listening rate. Used offline for the room and comparison exports.
function weights(sr) {
  const k = Math.tan(Math.PI * 1681.974450955533 / sr);
  const q = .7071752369554196, vh = Math.pow(10,3.999843853973347/20);
  const vb = Math.pow(vh,.4996667741545416), d=1+k/q+k*k;
  const r = Math.tan(Math.PI * 38.13547087602444 / sr);
  const rq=.5003270373238773, f=1+r/rq+r*r;
  return [
    [(vh+vb*k/q+k*k)/d,2*(k*k-vh)/d,(vh-vb*k/q+k*k)/d,2*(k*k-1)/d,(1-k/q+k*k)/d],
    [1,-2,1,2*(r*r-1)/f,(1-r/rq+r*r)/f]
  ];
}

export function measure(left,right,sampleRate) {
  const [[a,b,c,d,e],[h,i,j,k,l]]=weights(sampleRate);
  const step=Math.round(.1*sampleRate);
  const length=Math.min(left.length,right.length);
  const sums=new Float64Array(Math.ceil(length/step));
  for (const x of [left,right]) {
    let s1=0,s2=0,t1=0,t2=0;
    for (let start=0; start<length; start+=step) {
      let power=0;
      const end=Math.min(start+step,length);
      for(let p=start;p<end;p++){
        const v=x[p]*a+s1;
        s1=x[p]*b-d*v+s2;
        s2=x[p]*c-e*v;
        const y=v*h+t1;
        t1=v*i-k*y+t2;
        t2=v*j-l*y;
        power+=y*y;
      }
      sums[start/step]+=power;
    }
  }
  const energy=[];
  for(let n=0;n+4<=Math.floor(length/step);n++)
    energy.push((sums[n]+sums[n+1]+sums[n+2]+sums[n+3])/(4*step));
  if(!energy.length&&length)energy.push(sums.reduce((a,b)=>a+b,0)/length);
  const lufs=e=>-.691+10*Math.log10(e);
  const mean=xs=>xs.length?xs.reduce((a,b)=>a+b,0)/xs.length:0;
  const audible=energy.filter(x=>lufs(x)>=-70);
  const gate=mean(audible)*.1;
  return lufs(mean(audible.filter(x=>x>=gate)));
}
