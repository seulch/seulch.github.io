// Gangnam street-level light transport bake, metric coordinates.
// Rasterise the actual building volumes. Integrate occluded lamp irradiance,
// then propagate diffuse light between visible wall and street patches.
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <thread>
#include <vector>
using namespace std;
constexpr int W=3240,H=2220,K=W*H;
constexpr float spacing=1.5f;
struct RGB{
  float r=0,g=0,b=0;
  RGB operator*(float x)const{return {r*x,g*x,b*x};}
  RGB operator*(RGB x)const{return {r*x.r,g*x.g,b*x.b};}
  RGB operator+(RGB x)const{return {r+x.r,g+x.g,b+x.b};}
};
struct Lamp{float x,y,z;RGB c;};
vector<Lamp> lamps;
vector<RGB> direct(K),ping(K),pong(K),albedo(K);
vector<float> roof(K),sky(K);
constexpr float tau=6.283185307f;
constexpr int rays=20;
array<array<int,2>,rays> dirs;
template<class F> void rows(F f){
  unsigned count=min(10u,max(2u,thread::hardware_concurrency()));
  vector<thread> pool;
  for(unsigned t=0;t<count;t++)pool.emplace_back([=](){
    for(int z=t;z<H;z+=count)for(int x=0;x<W;x++)f(x,z,z*W+x);
  });
  for(auto &t:pool)t.join();
}
int main(){
  char kind;
  float x,z,w,l,h,yaw;int style;
  const RGB paints[4]={{.24,.31,.4},{.43,.46,.48},{.52,.34,.23},{.38,.39,.42}};
  while(scanf(" %c",&kind)==1){
    if(kind=='b'){
      if(scanf("%f%f%f%f%f%f%d",&x,&z,&w,&l,&h,&yaw,&style)!=7||style<0||style>=4)return 1;
      const float dx=(x+2260)/spacing-.5f,dz=(z+1760)/spacing-.5f;
      const float r=hypotf(w,l)/spacing/2+1,c=cosf(yaw)*spacing,s=sinf(yaw)*spacing;
      for(int j=max(0,int(dz-r));j<=min(H-1,int(dz+r));++j)
        for(int i=max(0,int(dx-r));i<=min(W-1,int(dx+r));++i){
          const float a=i-dx,b=j-dz;
          if(fabs(a*c-b*s)<w*.5f&&fabs(a*s+b*c)<l*.5f){
            roof[j*W+i]=h;albedo[j*W+i]=paints[style];
          }
        }
    }else{
      Lamp p;
      if(scanf("%f%f%f%f%f%f",&p.x,&p.z,&p.y,&p.c.r,&p.c.g,&p.c.b)!=6)return 1;
      p.x=(p.x+2260)/spacing-.5f;p.z=(p.z+1760)/spacing-.5f;
      lamps.push_back(p);
    }
  }
  for(int d=0;d<rays;d++){
    float angle=(d+.337f)*tau/rays;
    dirs[d]={int(cosf(angle)*1024),int(sinf(angle)*1024)};
  }
  for(const Lamp& p:lamps){
    int r=p.y>5?14:8;
    for(int j=max(0,int(p.z-r));j<=min(H-1,int(p.z+r));++j){
      for(int i=max(0,int(p.x-r));i<=min(W-1,int(p.x+r));++i){
        int k=W*j+i;float dx=i-p.x,dz=j-p.z,d=dx*dx+dz*dz;
        if(d>=r*r)continue;
        int steps=max(1,int(sqrtf(d)*1.3f));bool visible=true;
        for(int s=1;s<steps;s++){
          int index=clamp(int(p.z+dz*s/steps+.5f),0,H-1)*W+clamp(int(p.x+dx*s/steps+.5f),0,W-1);
          if(roof[index]>p.y){visible=false;break;}
        }
        if(!visible)continue;
        const float range=d*spacing*spacing+p.y*p.y;
        float f=(1-d/(r*r));
        direct[k]=direct[k]+p.c*(f*f*p.y/(range*sqrtf(range)));
      }
    }
  }
  rows([](int x,int z,int k){
    if(!roof[k])albedo[k]={.21,.23,.26};
    else {ping[k]=direct[k]*albedo[k];return;}
    float ambient=0;
    for(auto &dir:dirs){
      float horizon=0;
      for(int step=1;step<=62;step+=1+step/6){
        const int i=x+((dir[0]*step+512)>>10),j=z+((dir[1]*step+512)>>10);
        if(i<0||i>=W||j<0||j>=H)break;
        float m=roof[j*W+i]/(step*spacing);
        horizon=max(horizon,m);
        if(m>6)break;
      }
      ambient+=1.f/(1.f+horizon*horizon);
    }
    sky[k]=ambient/rays;
    ping[k]=direct[k]*albedo[k];
  });
  for(int bounce=0;bounce<2;++bounce){
    rows([](int x,int z,int k){
      RGB sum;
      for(auto &dir:dirs){
        // Gather only across clear line of sight. The first occluder is a diffuse wall.
        for(int step=1;step<10;step++){
          const int i=x+((dir[0]*step+512)>>10),j=z+((dir[1]*step+512)>>10);
          if(i<0||i>=W||j<0||j>=H)break;
          const int dest=j*W+i;
          if(roof[dest]){sum=sum+ping[dest]*(1.1f/(1+.052f*step*step));break;}
          if(step==1||step==3||step==6)sum=sum+ping[dest]*(roof[k]?.41f:.13f);
        }
      }
      RGB spill=sum*(1.f/rays);
      pong[k]=spill*albedo[k];
      direct[k]=direct[k]+spill;
    });
    swap(ping,pong);
  }
  // RGB stores sqrt-compressed incident light and alpha stores sky visibility.
  FILE* f=fopen("irradiance.pam","wb");if(!f)return 2;
  fprintf(f,"P7\nWIDTH %d\nHEIGHT %d\nDEPTH 4\nMAXVAL 255\nTUPLTYPE RGB_ALPHA\nENDHDR\n",W,H);
  vector<unsigned char> rgba(K*4);
  for(int k=0;k<K;++k){
    const RGB c=direct[k];const auto encode=[](float a){return (int)min(255.f,158.f*sqrtf(a));};
    rgba[4*k]=encode(c.r);rgba[4*k+1]=encode(c.g);rgba[4*k+2]=encode(c.b);
    rgba[4*k+3]=min(255,32+int(sky[k]*223));
  }
  fwrite(rgba.data(),1,rgba.size(),f);fclose(f);
  fprintf(stderr,"%d lights · %d probes · 2 diffuse bounces\n",int(lamps.size()),K);
}
