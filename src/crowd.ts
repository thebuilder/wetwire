import type { Geo } from './core';
import { personParts, black, leather, steel, ash, graphite, cloth, skin, lining, trim } from './personparts';

// A batch per cut of clothing. Colours, scale and animation remain per person.
// Negative codes keep the underlying gait but use specialist stances in the rig.
const relaxed = 0, heavy = 1, hunched = 2, upright = 3, quick = 4;
export const builds = {
  heavy: -heavy, hunter: -quick, operator: -hunched, medic: -upright,
  commuter: upright, hood: hunched, puffer: relaxed, messenger: quick,
  stevedore: heavy, mechanic: hunched, marshal: upright, technician: relaxed, lab: upright, scientist: upright,
  sentry: upright, guard: heavy, colonel: upright, police: upright, corporate: heavy,
  ganger: quick, bruiser: heavy, boss: heavy, courier: quick, executive: upright,
};
export type Cut = keyof typeof builds;
const street: Cut[] = ['commuter','hood','puffer','messenger'];
const port: Cut[] = ['mechanic','stevedore','marshal','hood','stevedore','mechanic','messenger','marshal'];

export function crowdCut(p, district:string): Cut {
  // IDs keep a person's build stable through fleeing, losing an umbrella
  // or changing allegiance, without advancing the simulation RNG.
  if (p.role) return p.role;
  switch (p.kind) {
    case 'militia':
      if (p.boss) return 'boss';
      if (district === 'warrens' || p.walker || (p.coat === 1 && p.fac !== 'follower')) return p.id % 3 === 1 ? 'bruiser' : 'ganger';
      return p.guard || p.id % 3 === 0 ? 'guard' : 'sentry';
    case 'colonel': return 'colonel';
    case 'cop': return 'police';
    case 'corp': return 'corporate';
    case 'courier': return 'courier';
    case 'exec': case 'chairman': return 'executive';
    default:
      if (p.sci) return 'scientist';
      if (district === 'docks' || district === 'airfield') return port[p.id % port.length];
      if (district === 'campus' && p.id % 3 !== 0) return p.id % 2 ? 'lab' : 'technician';
      return street[p.id % street.length];
  }
}

const ice = [.22,.89,1], ivory = [.78,.81,.76], amber = [.96,.49,.065], rust = [.69,.116,.036];
const fatigue = [.13,.16,.108], navy = [.046,.099,.176];

export function crowdBody(g:Geo, cut:Cut) {
  const { shape, block, panel } = personParts(g);
  const build = Math.abs(builds[cut]);
  const bulky = build === heavy, fast = build === quick;
  const uniform = cut === 'guard' || cut === 'sentry', corp = cut === 'corporate';
  const streetwear = street.includes(cut);
  const lab = cut === 'lab' || cut === 'scientist';
  const ranks = cut === 'colonel' || cut === 'police';
  const coat = cut === 'colonel' || cut === 'executive' || lab;
  const vest = cut === 'stevedore' || cut === 'marshal';
  const padded = cut === 'puffer' || cut === 'hood' || cut === 'mechanic';
  const w = bulky ? 1.16 : fast || lab ? .86 : padded ? 1.04 : .96;
  const boots = uniform || bulky || vest;
  const trousers = uniform ? fatigue : vest || cut === 'mechanic' ? navy : [.061,.071,.104];
  const sleeves = cut === 'ganger' || cut === 'bruiser' ? skin : corp || vest || cut === 'courier' ? graphite : cloth;

  // Keep the articulated knees, feet and elbows on the same pivots as the squad.
  shape(15,trousers,0,0,.828,1.022,.377*w,.243,.342*w,.237);
  for (const side of [-1,1]) {
    const thigh = side<0 ? 2 : 3, shin = thigh+9, arm = thigh+2, fore = arm+9;
    const x = side*(cut==='heavy' ? .211 : bulky ? .161 : fast ? .119 : .134), ax = side*.29;
    shape(thigh,trousers,x,0,.475,.944,.15*w,.166,.188*w,.215);
    shape(shin,trousers,x,0,.081,.529,.127*w,.155,.145*w,.17);
    if (boots) shape(shin,corp ? cloth : leather,x,0,.08,.381,.155*w,.184,.174*w,.201);
    shape(shin+.25,fast ? steel : black,x,.055,0,.119,.162*w,.293,.141*w,.201,-.046);
    shape(arm,sleeves,ax,0,1.124,1.476,.134*w,.159,.189*w,.216);
    shape(fore,cut === 'mechanic' ? skin : sleeves,ax,0,.892,1.182,.102*w,.131,.135*w,.158);
    shape(fore,boots || corp ? leather : skin,ax,.016,.785,.921,.091*w,.122,.11*w,.119);
    if (uniform || corp || cut === 'boss') {
      shape(arm,corp ? cloth : lining,ax,0,1.29,1.529,.219*w,.257,.173*w,.202);
      shape(arm,corp ? trim : rust,ax,0,1.26,1.345,.21*w,.225);
    } else if (padded) {
      shape(arm,cloth,ax,0,1.15,1.495,.187,.224,.205,.251);
    } else if (ranks || vest) {
      shape(arm,ranks ? trim : ivory,ax,0,1.301,1.38,.184,.218);
    }
  }
  shape(0,cloth,0,0,.964,1.443,.353*w,.251,.516*w,.298);
  shape(0,cloth,0,0,1.435,1.516,.564*w,.317,.324,.214);
  shape(1,skin,0,0,1.464,1.644,.137,.148);
  shape(1,skin,0,.028,1.552,1.711,.146,.168,.224,.236,-.014);
  shape(1,skin,0,.014,1.704,1.851,.224,.242,.193,.206,-.024);

  if (streetwear || lab || cut === 'executive' || cut === 'boss' || cut === 'ganger') {
    shape(1,black,0,-.015,1.744,1.9,.252,.272,.179,.19,-.029);
    shape(1,black,0,-.078,1.638,1.785,.196,.134,.246,.165);
  }
  if (coat) {
    const hem = cut === 'colonel' ? .34 : cut === 'scientist' ? .47 : .674;
    shape(9,cloth,0,-.05,hem,1.033,.559,.43,.392,.289,.05);
    shape(0,lining,0,0,1.395,1.549,.598,.352,.32,.227);
    panel(0,cut === 'colonel' ? black : navy,[[-.1,1.49,.157],[.1,1.49,.157],[0,1.091,.144]]);
    if (lab) block(0,navy,-.184,1.216,.124,-.082,1.336,.16);
  }
  if (cut === 'heavy') {
    // The helmet sits down inside a wide, sloping blast collar.
    shape(0,graphite,0,0,.91,1.52,.62,.49,.87,.61);
    shape(0,black,0,0,.92,1.042,.69,.53);
    shape(16,steel,0,-.093,1.43,1.74,1.01,.62,.69,.48);
    shape(1,black,0,.086,1.57,1.925,.423,.51,.353,.382);
    shape(1,graphite,0,.07,1.795,1.981,.467,.526,.296,.345);
    block(1,amber,-.161,1.718,.314,.161,1.78,.344);
    // Keep the plates wide when both arms come forward to shoot.
    for(const s of [-1,1]) {
      shape(16,black,s*.426,0,1.245,1.56,.457,.585,.38,.472);
      shape(16,amber,s*.426,0,1.361,1.603,.475,.583,.412,.516);
      shape(16,graphite,s*.426,0,1.59,1.693,.419,.53,.324,.394);
      shape(s<0?13:14,graphite,s*.32,0,.874,1.233,.268,.272,.326,.309);
      shape(s<0?2:3,graphite,s*.211,0,.51,.93,.307,.297);
      shape(s<0?11:12,steel,s*.211,.033,.146,.535,.214,.253,.28,.307);
    }
    block(0,black,-.27,1.01,-.436,.27,1.59,-.206);
    block(0,amber,-.261,1.382,-.45,.261,1.505,-.435);
  } else if (cut === 'hunter') {
    // A black mask under a red hood, with a single swept, torn half-cloak.
    const red = [.94,.065,.028];
    shape(1,red,0,-.023,1.54,1.876,.475,.438,.449,.508);
    shape(1,red,0,-.023,1.87,2.053,.45,.51,.227,.232,-.14);
    shape(1,black,0,.176,1.536,1.875,.218,.2,.369,.251);
    shape(16,red,0,-.061,1.295,1.622,.869,.489,.51,.527);
    shape(0,black,0,0,.885,1.236,.408,.344,.509,.369);
    shape(4,rust,-.314,0,1.133,1.505,.248,.292,.283,.384);
    shape(0,rust,-.217,-.129,.956,1.464,.43,.464,.504,.449);
    panel(0,leather,[[-.321,1.445,.171],[-.206,1.492,.193],[.224,1.117,.204],[.161,1.026,.196]]);
    // The trailing edge shares the coat rig so it lifts and twists in a sprint.
    panel(9,red,[[-.38,1.42,.012],[-.32,1.48,-.259],[-.77,.467,-.776],[-.58,.686,-.223]]);
    panel(9,red,[[-.32,1.48,-.259],[.202,1.446,-.256],[-.347,.686,-.733],[-.77,.467,-.776]]);
    panel(9,rust,[[.202,1.446,-.256],[.295,1.38,-.16],[-.062,.319,-.69],[-.347,.686,-.733]]);
    shape(9,leather,.118,-.192,.485,1.013,.245,.21,.206,.3,.121);
  } else if (cut === 'operator') {
    // Tall one-sided radio mast, stub antenna and a ribbed battery pack.
    const blue = [.042,.463,.83];
    block(0,black,-.372,.962,-.58,.372,1.776,-.107);
    block(0,blue,-.378,1.53,-.588,.378,1.799,-.112);
    for(const y of [1.046,1.249]) block(0,steel,-.3,y,-.618,.3,y+.093,-.57);
    for (const s of [-1,1]) {
      const x=s*.293, height=s<0?2.645:2.156;
      block(0,graphite,x-.066,1.74,-.483,x+.066,height,-.335);
      block(0,ice,x-.069,height-.183,-.489,x+.069,height,-.331);
      shape(1,ice,s*.169,0,1.593,1.831,.122,.237);
    }
    shape(1,navy,0,.008,1.732,1.945,.361,.336,.264,.31);
    shape(16,blue,0,0,1.298,1.567,.744,.423,.491,.392);
    shape(13,ice,-.29,0,.94,1.162,.217,.234);
    shape(9,navy,0,-.021,.76,1.062,.543,.389,.476,.34);
  } else if (cut === 'medic') {
    // Long ivory field coat, dark waist and a hard red case at the hip.
    const red = [.83,.038,.033];
    shape(1,ivory,0,0,1.735,2.018,.451,.469,.32,.308);
    shape(1,red,0,0,1.711,1.812,.461,.482);
    for(const s of [-1,1]) {
      shape(s<0?4:5,red,.29*s,0,1.169,1.37,.239,.278);
      shape(s<0?4:5,ivory,.29*s,0,1.345,1.524,.268,.313,.202,.24);
      shape(9,ivory,s*.178,-.069,.38,1.024,.454,.497,.24,.317,.059);
    }
    shape(0,ivory,0,0,.985,1.504,.437,.364,.589,.396);
    shape(15,leather,0,0,.944,1.054,.569,.412);
    block(15,red,.237,.587,-.427,.61,1.046,.125);
    block(15,black,.23,.907,-.433,.62,.981,.13);
    block(0,red,-.255,1.067,-.374,.255,1.485,-.134);
    block(0,ivory,-.264,1.234,-.383,.264,1.335,-.366);
    panel(0,red,[[-.239,1.5,.203],[-.085,1.5,.203],[.238,1.053,.194],[.098,1.053,.194]]);
  } else if (cut === 'technician') {
    // Short work smock, tied-back hair and tablet satchel.
    shape(1,leather,0,-.013,1.719,1.919,.267,.277,.203,.201,-.047);
    shape(1,leather,0,-.18,1.498,1.86,.089,.115,.148,.152,.025);
    shape(0,navy,0,0,1.405,1.549,.491,.316,.257,.231);
    shape(0,cloth,0,0,.833,1.42,.479,.341,.508,.334);
    block(15,navy,-.284,.687,-.201,-.084,1.063,.059);
    block(0,ash,-.153,1.206,.164,-.047,1.342,.183);
  } else if (cut === 'bruiser') {
    // Shaved head and a broad, sleeveless vest with a raised back collar.
    shape(16,leather,0,-.091,1.381,1.614,.607,.309,.467,.238);
    shape(1,rust,0,.024,1.687,1.785,.274,.273);
    shape(0,leather,0,0,1.002,1.394,.435,.352,.596,.377);
    for (const side of [-1,1]) {
      const x=side*.19;
      block(0,cloth,x-.069,.951,-.169,x+.069,1.477,.19);
      shape(side<0 ? 13 : 14,black,.29*side,0,.902,1.105,.161,.191);
    }
    shape(5,rust,.29,0,1.23,1.345,.201,.243);
  } else if (uniform || corp) {
    // Broad pale ceramic shell for corporate security, canvas webbing for militia.
    shape(0,corp ? cloth : lining,0,0,1.065,1.45,.415*w,.323,.551*w,.384);
    shape(0,black,0,0,.953,1.061,.406*w,.29);
    shape(1,black,0,.015,1.649,1.789,.266,.304);
    shape(1,corp ? cloth : fatigue,0,-.012,1.746,1.948,.333,.369,.213,.222);
    if (corp) {
      shape(1,graphite,0,.071,1.56,1.678,.197,.183,.263,.236);
      shape(16,cloth,0,-.058,1.414,1.609,.581,.334,.474,.298);
      block(0,black,-.17,1.069,-.261,.17,1.485,-.171);
      block(0,trim,-.126,1.323,-.27,.126,1.382,-.259);
      block(10,trim,-.075,1.685,.159,.075,1.702,.17);
    } else {
      shape(1,fatigue,0,.002,1.721,1.794,.369,.401);
      shape(1,[.355,.362,.192],0,-.012,1.783,1.944,.343,.375,.235,.256);
      shape(0,fatigue,0,.056,1.102,1.268,.416*w,.31);
      block(0,rust,-.176,1.329,-.205,.176,1.407,-.18);
      for (const s of [-1,1]) {
        const x=s*.137;
        block(0,leather,x-.037,1.046,.137,x+.037,1.491,.192);
      }
      if (cut === 'guard') {
        block(0,leather,-.236,.977,-.373,.236,1.532,-.112);
        shape(0,fatigue,0,-.244,1.446,1.589,.511,.306,.442,.257);
        block(0,rust,-.15,1.223,-.385,.15,1.298,-.372);
      }
    }
  } else if (ranks) {
    const officer = cut === 'colonel';
    shape(1,black,0,.049,1.754,1.805,officer ? .314 : .293,officer ? .427 : .384);
    shape(1,officer ? rust : navy,0,0,1.79,officer ? 1.932 : 1.906,.279,.303,
      officer ? .394 : .298,officer ? .371 : .298,.019);
    shape(0,black,0,0,.943,1.052,.427,.291);
    if (officer) {
      for (const s of [-1,1]) shape(s<0 ? 4 : 5,amber,s*.279,0,1.433,1.515,.212,.242);
    } else {
      shape(0,navy,0,0,1.056,1.433,.403,.315,.528,.356);
      shape(0,ash,0,0,1.313,1.394,.528,.369);
      block(0,trim,-.177,1.22,-.187,.177,1.296,-.17);
    }
  } else if (cut === 'courier') {
    shape(1,black,0,.017,1.565,1.882,.281,.306,.334,.337);
    shape(1,amber,0,-.011,1.774,1.954,.349,.383,.216,.233);
    block(0,black,-.238,.922,-.393,.238,1.571,-.116);
    block(0,amber,-.214,.979,-.407,.214,1.504,-.328);
    block(0,graphite,-.219,1.199,-.413,.219,1.296,-.384);
    shape(0,amber,0,0,1.338,1.485,.541,.326,.451,.298);
  } else if (cut === 'ganger' || cut === 'boss') {
    shape(1,rust,0,0,1.817,1.997,.113,.276,.071,.221,-.077);
    shape(0,leather,0,0,1.425,1.594,.464,.291,.331,.274);
    if (cut === 'boss') {
      shape(16,cloth,0,-.079,1.369,1.73,.744,.423,.542,.326);
      shape(9,lining,0,-.118,.534,.994,.651,.414,.454,.286,.076);
    } else {
      shape(4,cloth,-.29,0,1.287,1.539,.229,.264,.17,.22);
      shape(14,black,.29,0,.909,1.102,.139,.163);
    }
  } else if (vest) {
    shape(0,cloth,0,0,.883,1.404,.487*w,.342,.506*w,.371);
    shape(0,ivory,0,0,1.104,1.191,.511*w,.373);
    if (cut === 'stevedore') {
      shape(1,amber,0,0,1.756,1.953,.318,.347,.217,.227);
      shape(1,amber,0,.034,1.739,1.8,.372,.42);
    } else {
      shape(1,navy,0,.044,1.772,1.909,.292,.399,.225,.219,-.049);
      for (const s of [-1,1]) shape(1,amber,s*.13,0,1.636,1.807,.099,.148);
    }
  } else if (padded) {
    shape(0,cloth,0,0,.873,1.408,.502,.363,.563,.396);
    shape(0,lining,0,0,.847,.947,.486,.36);
    if (cut === 'puffer') {
      shape(0,graphite,0,0,1.241,1.404,.552,.393,.579,.41);
      shape(0,graphite,0,0,.884,1.011,.529,.374,.529,.385);
    }
    if (cut === 'hood') {
      shape(16,cloth,0,-.041,1.364,1.636,.683,.388,.401,.381);
      shape(1,cloth,0,-.084,1.515,1.879,.393,.28,.361,.315);
      shape(1,cloth,0,0,1.793,1.982,.381,.402,.221,.231,-.053);
      for (const s of [-1,1]) shape(1,cloth,s*.131,.037,1.546,1.849,.131,.181,.123,.241);
      shape(9,cloth,0,-.06,.598,1.011,.651,.429,.484,.359,.059);
    } else {
      const knit = cut === 'mechanic' ? rust : lining;
      shape(1,knit,0,0,1.734,1.978,.283,.293,.178,.194,-.068);
      shape(1,knit,0,0,1.722,1.819,.302,.328);
      if (cut === 'mechanic') {
        block(0,graphite,-.161,1.006,-.351,.161,1.524,-.129);
        block(0,steel,-.131,1.309,-.359,.131,1.397,-.337);
      } else shape(0,lining,0,0,1.398,1.59,.531,.39,.362,.345);
    }
  } else if (cut === 'messenger') {
    shape(1,black,0,-.16,1.809,1.992,.176,.175,.151,.142,-.036);
    panel(0,leather,[[-.24,1.453,.134],[-.173,1.479,.141],[.197,1.015,.15],[.121,.989,.15]]);
    block(15,leather,.128,.685,-.192,.359,1.011,.092);
    block(15,steel,.194,.871,.092,.279,.923,.108);
  } else if (cut === 'commuter') {
    shape(0,lining,0,0,1.452,1.552,.292,.229);
    panel(0,ivory,[[-.091,1.496,.152],[.091,1.496,.152],[0,1.273,.162]]);
    block(14,leather,.286,.462,-.175,.402,.732,.245);
    block(14,graphite,.301,.71,-.045,.356,.828,.115);
  } else if (cut === 'scientist') {
    shape(1,ivory,0,-.018,1.739,1.934,.283,.301,.224,.219,-.033);
    shape(1,ivory,0,-.154,1.799,1.984,.184,.195,.139,.125);
    shape(16,navy,0,.018,1.462,1.597,.401,.32,.282,.237);
  }
  if (streetwear) {
    shape(7,lining,-.181,.046,1.973,2.211,1.128,1.128,.074,.074);
    shape(7,trim,-.181,.046,1.941,1.978,1.148,1.148,1.125,1.125);
    block(8,steel,-.327,1.004,0,-.291,2.106,.037);
  }
}
