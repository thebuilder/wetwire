import { K, type Geo } from './core';

export const black = [.017,.022,.038], leather = [.047,.042,.058], steel = [.32,.36,.41];
export const oxblood = [.44,.035,.057], ash = [.57,.60,.63], graphite = [.13,.145,.17];
export const cloth = 1, skin = 2, lining = 3, trim = 4;
type Finish = number[] | 1 | 2 | 3 | 4;
const material = (color:Finish, part:number) => [K.BASIC, 0, typeof color === 'number' ? color : 0, part];
const base = (color:Finish) => typeof color === 'number' ? [1,1,1] : color;

export function personParts(g:Geo) {
  function shape(part:number, color:Finish, x:number,z:number,y:number,Y:number,
                 width:number,depth:number,top=width,back=depth,shift=0) {
    g.prism(x,z,y,Y,width,depth,top,back,8,base(color),material(color,part),shift);
  }
  function block(part:number,color:Finish,x:number,y:number,z:number,X:number,Y:number,Z:number) {
    g.box(x,y,z,X,Y,Z,base(color),material(color,part),true);
  }
  // Folded fabric has a separate, darker inner face visible from above.
  function panel(part:number, color:Finish, pts:number[][], inside=[0,1.3,0]) {
    const mat = material(color,part);
    g.poly(pts,base(color),mat,inside);
    const opposite = pts[0].map((v,i)=>2*v-inside[i]);
    g.poly(pts,black,material(black,part),opposite);
  }

  return { shape, block, panel };
}
