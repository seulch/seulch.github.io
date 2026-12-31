// Decide once per 90 sorted animation-frame intervals, in milliseconds.
// Browsers can pace even an empty page at exactly 30 Hz. A lower pixel
// count helps GPU-bound frames but cannot change that refresh limit.
export class ResolutionControl{
  trial=0;
  capped=false;
  stable=0;

  choose(scale,times,mean){
    const p95=times[85];
    const steady30=times[9]>=31&&times[45]>=32&&times[45]<=35&&p95<=36&&(mean<35||times[88]<38);
    if(steady30){
      if(this.trial){
        const original=this.trial;
        this.trial=0;
        this.capped=true;
        return original;
      }
      // Test one cheaper frame window in case reducing the load can
      // get a 60 Hz browser back above half rate.
      if(!this.capped&&scale===1){
        this.trial=scale;
        return scale-.08;
      }
      // If a heavy scene forced a reduction, cautiously try restoring
      // detail after three stable windows at the new scale.
      this.capped=true;
      if(scale<1&&++this.stable>=3){
        this.stable=0;
        return Math.min(1,scale+.04);
      }
      return scale;
    }
    this.trial=0;
    this.stable=0;
    if(mean>26||p95>36)return Math.max(.63,scale-.08);
    if(mean<18&&p95<20){
      this.capped=false;
      return Math.min(1,scale+.04);
    }
    return scale;
  }
}
