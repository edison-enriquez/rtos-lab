// Métricas de un orden: cruces de aristas, aristas hacia atrás, solapes y tamaño
module.exports=function metric(nodes,edges,NW=200,NH=64){
  const by=Object.fromEntries(nodes.map(n=>[n.id,n]));
  const seg=[];edges.filter(e=>by[e.from]&&by[e.to]).forEach(e=>{const a=by[e.from],b=by[e.to];const pts=[[a.x+NW,a.y+NH/2],...(e.via||[]).map(v=>[v.x,v.y]),[b.x,b.y+NH/2]];for(let i=0;i+1<pts.length;i++)seg.push([pts[i][0],pts[i][1],pts[i+1][0],pts[i+1][1],e]);});
  const cr=(p,q)=>{const d=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);const A=[p[0],p[1]],B=[p[2],p[3]],C=[q[0],q[1]],D=[q[2],q[3]];
    if(p[4].from===q[4].from||p[4].to===q[4].to||p[4].from===q[4].to||p[4].to===q[4].from)return false;return d(A,B,C)*d(A,B,D)<0&&d(C,D,A)*d(C,D,B)<0;};
  let cross=0;for(let i=0;i<seg.length;i++)for(let j=i+1;j<seg.length;j++)if(cr(seg[i],seg[j]))cross++;
  const back=edges.filter(e=>by[e.from]&&by[e.to]&&by[e.to].x<by[e.from].x+NW-1).length;
  let over=0;for(let i=0;i<nodes.length;i++)for(let j=i+1;j<nodes.length;j++){const a=nodes[i],b=nodes[j];if(Math.abs(a.x-b.x)<NW&&Math.abs(a.y-b.y)<NH)over++;}
  // atraviesan nodos: segmentos que pasan por encima de otro bloque
  let thru=0;seg.forEach(s=>nodes.forEach(n=>{if(n.id===s[4].from||n.id===s[4].to)return;for(let k=1;k<20;k++){const t=k/20,x=s[0]+(s[2]-s[0])*t,y=s[1]+(s[3]-s[1])*t;if(x>n.x&&x<n.x+NW&&y>n.y&&y<n.y+NH){thru++;return;}}}));
  const W=Math.max(...nodes.map(n=>n.x))+NW-Math.min(...nodes.map(n=>n.x)),H=Math.max(...nodes.map(n=>n.y))+NH-Math.min(...nodes.map(n=>n.y));
  return {cruces:cross,atras:back,solapes:over,atraviesan:thru,ancho:W,alto:H};
};
