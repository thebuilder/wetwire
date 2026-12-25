import type { Geo } from './core';
import { personParts, black, leather, steel, oxblood, ash, graphite, cloth, skin, lining, trim } from './personparts';
import type { AgentLook } from './terminal/doll';

export const outfits = ['MUNK', 'YATES', 'BRANDT', 'SAINT'] as const;
export type FieldLook = Pick<AgentLook, 'hair' | 'scar'> & { outfit: number, mods?: AgentLook['mods'] };

export function agentBody(g:Geo, look:FieldLook) {
  const name = outfits[look.outfit];
  const heavy = name === 'BRANDT', runner = name === 'YATES', punk = name === 'SAINT';
  const w = heavy ? 1.18 : runner ? .87 : punk ? .95 : 1;
  const { shape, block, panel } = personParts(g);
  shape(15,black,0,0,.83,1.03,.37*w,.26,.3*w,.23);
  shape(0,cloth,0,0,.96,1.46,.344*w,.253,.505*w,.31);
  shape(0,cloth,0,0,1.45,1.53,.506*w,.31,.294,.22);
  shape(0,black,0,0,.974,1.043,.39*w,.29);
  block(0,steel,-.043,.987,.143,.043,1.029,.155);

  // The coat wraps from the centre vent to an open front. The shorter
  // front edge clears the knee, while the back hangs below it.
  const hem = heavy ? .443 : runner ? .35 : punk ? .705 : .216;
  const collar = heavy ? 1.65 : runner ? 1.6 : punk ? 1.71 : 1.68;
  for (const side of [-1,1]) {
    const x = side*(heavy ? .143 : runner ? .098 : .116);
    const thigh = side < 0 ? 2 : 3, shin = thigh+9, foot = shin+.25;
    shape(thigh,black,x,0,.48,.936,.14*w,.165,.185*w,.212);
    shape(shin,black,x,0,.09,.525,.112*w,.155,.145*w,.17);
    shape(shin,leather,x,0,.09,runner ? .455 : .33,.139*w,.171,.164*w,.185);
    shape(shin,lining,x,.053,.422,.546,.14*w,.118,.15*w,.123);
    shape(foot,black,x,.053,0,.121,.157*w,.31,.146*w,.21,-.045);
    shape(foot,leather,x,.099,.056,.127,.153*w,.188,.146*w,.126,-.035);

    const arm = side < 0 ? 4 : 5, fore = arm+9;
    const ax = side*(heavy ? .31 : runner ? .232 : .265);
    const chrome = (punk && side<0) || !!look.mods?.arms;
    if (look.mods?.legs) shape(shin,steel,x,.028,.16,.46,.165*w,.19,.19*w,.22);
    if (look.mods?.chest) shape(arm,graphite,ax,0,1.31,1.525,.248,.292,.177,.24);
    if (look.mods?.arms) shape(fore,ash,ax,0,.965,1.135,.173,.2,.16,.19);
    shape(arm,cloth,ax,0,1.13,1.475,.132*w,.151,.173*w,.226);
    shape(arm,trim,ax,0,1.405,1.503,.177*w,.231,.142*w,.184);
    shape(fore,chrome ? steel : cloth,ax,0,.898,1.184,.115*w,.146,.136*w,.164);
    shape(fore,black,ax,0,.878,.946,.126*w,.147);
    shape(fore,leather,ax,.016,.781,.924,.094*w,.121,.104*w,.121);
    if (chrome) shape(fore,graphite,ax,0,1.045,1.09,.135,.164);

    const s = side*w, h = hem + (punk && side>0 ? .127 : 0);
    const waist = [[0,1.012,-.136],[s*.14,1.012,-.115],[s*.184,1.012,0],
                   [s*.153,1.012,.108],[s*.016,1.012,.142]];
    const back = punk ? -.179 : heavy ? -.25 : -.285;
    const edge = [[s*.012,h,back],[s*.22,h,back+.034],[s*.267,h+.021,-.078],
                  [s*.244,h+.059,.101],[s*(runner ? .21 : .145),h+.107,.16]];
    for (let i=0;i<4;i++) panel(9,i===1 ? lining : cloth,[waist[i],edge[i],edge[i+1],waist[i+1]],[0,.8,0]);

    // Raised collar, narrow lapels and a rain flap across the shoulders.
    const facing = runner ? oxblood : punk ? graphite : lining;
    panel(16,facing,[[0,1.49,-.126],[side*.151,1.475,-.119],[side*.213,collar,-.174],[0,collar,-.188]]);
    panel(16,facing,[[side*.151,1.475,-.119],[side*.108,1.463,.145],
                     [side*.171,collar-.058,.083],[side*.213,collar,-.174]]);
    panel(0,punk ? leather : graphite,[[s*.108,1.528,.121],[s*.196,1.405,.126],
                                     [s*.021,heavy ? 1.256 : 1.108,.152],[s*.059,1.426,.169]]);
    panel(0,trim,[[0,1.51,-.137],[s*.291,1.48,-.114],[s*.226,heavy ? 1.22 : 1.334,-.158],[0,1.303,-.183]]);
    if (heavy) {
      shape(arm,trim,ax,0,1.33,1.49,.215,.257,.197,.235);
      for (const y of [1.105,1.226,1.347]) block(0,steel,s*.092-.014,y,.139,s*.092+.014,y+.026,.16);
    }
  }

  if (name==='MUNK') {
    // A sliver of shirt and tie under the lapels, deck on the right hip.
    panel(0,ash,[[-.093,1.493,.153],[.093,1.493,.153],[0,1.231,.158]]);
    panel(0,black,[[-.022,1.478,.16],[.022,1.478,.16],[.035,1.258,.161],[-.035,1.258,.161]]);
    block(15,leather,.128,.781,-.179,.241,1.032,-.041);
    block(15,trim,.149,.942,-.184,.227,.966,-.178);
  } else if (runner) {
    shape(0,oxblood,0,.014,1.467,1.553,.257,.249,.243,.22);
    panel(0,black,[[-.206,1.453,.141],[-.155,1.47,.15],[.156,1.023,.154],[.09,1.017,.157]]);
    block(15,leather,.085,.78,-.194,.239,1.031,-.072);
  } else if (heavy) {
    shape(0,black,0,0,1.414,1.569,.283,.292,.257,.239);
    block(0,trim,-.186,1.39,.132,-.096,1.41,.159);
  } else {
    shape(0,leather,0,0,1.42,1.588,.296,.278,.268,.24);
    shape(4,graphite,-.27,0,1.35,1.51,.205,.251,.178,.192);
    shape(2,leather,-.116,0,.58,.659,.185,.207);
    panel(0,steel,[[.089,1.457,.166],[.11,1.45,.166],[-.067,1.041,.15],[-.088,1.046,.15]]);
  }

  // Close cuts, an angular jaw and wraparound smoke glass.
  shape(1,skin,0,0,1.471,1.644,.132,.148);
  shape(1,skin,0,.045,1.56,1.666,.126,.165,.211,.208,-.017);
  shape(1,skin,0,.028,1.665,1.79,.211,.21,.219,.254,-.021);
  shape(1,skin,0,.007,1.785,1.863,.219,.255,.155,.168,-.013);
  block(1,skin,-.017,1.641,.121,.017,1.706,.156);
  block(1,leather,-.04,1.607,.129,.04,1.618,.139);
  for (const s of [-1,1]) {
    shape(1,black,s*.104,.027,1.677,1.737,.024,.139);
    panel(1,black,[[s*.116,1.736,.082],[s*.112,1.683,.08],[s*.063,1.673,.144],[s*.07,1.735,.145]]);
  }
  block(1,black,-.072,1.674,.119,.072,1.736,.147);
  block(10,trim,-.066,1.711,.146,heavy ? -.023 : .059,1.723,.15);
  if (look.mods?.eyes) block(1,steel,-.129,1.686,.111,.129,1.729,.147);
  if (look.mods?.brain) block(1,steel,-.143,1.65,-.095,-.103,1.8,.037);
  if (look.mods?.heart) block(0,steel,.052,1.261,.145,.16,1.36,.18);
  if (look.scar) panel(1,[.39,.115,.065],[[.061,1.68,.125],[.075,1.68,.121],[.037,1.596,.134]]);

  if (look.hair === 'bob') {
    // A sharp asymmetric cut tucked behind one ear.
    shape(1,black,0,-.077,1.617,1.802,.189,.144,.24,.17);
    shape(1,black,0,.004,1.778,1.908,.241,.285,.169,.189,-.044);
    panel(1,leather,[[-.087,1.899,.051],[.112,1.832,.113],[.134,1.636,.124],[.076,1.771,.141]]);
    panel(1,black,[[.112,1.832,.113],[.12,1.812,-.114],[.128,1.635,-.011],[.134,1.636,.124]]);
  } else if (look.hair === 'mohawk') {
    shape(1,graphite,0,0,1.778,1.858,.222,.266,.17,.201,-.024);
    shape(1,ash,0,.011,1.79,1.906,.153,.255,.118,.188,-.052);
  } else if (look.hair !== 'bald') {
    shape(1,black,0,-.04,1.699,1.802,.212,.211,.23,.221);
    shape(1,black,0,0,1.788,1.889,.234,.279,.181,.178,look.hair==='crop' ? -.023 : -.079);
    for (const s of [-1,1]) shape(1,graphite,s*.109,0,1.726,1.798,.019,.082,.021,.132);
  }
}
