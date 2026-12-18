// Orthographic reconstruction keeps the digital surface attached to each
// building when the player pans, changes zoom or turns the camera.
export const NETWORK_FS = `
uniform float uWireTime;
float wireHash(vec2 p) {
  p = fract(p * vec2(.1031,.11369));
  p += dot(p,p.yx+19.19);
  return fract((p.x+p.y)*p.x);
}
// A tiny 3 x 5 alphabet with a blank gutter. Read the rows high bit first.
float glyph(vec2 uv, float seed) {
  ivec2 cell = ivec2(floor(fract(uv)*vec2(4.,6.)));
  if (cell.x>=3 || cell.y>=5) return 0.;
  const int bits[16] = int[16](31599,11415,29671,29647,23497,31183,31215,29257,
                             31727,31695,23213,11114,25254,14826,25380,18844);
  return float((bits[int(seed*16.)] >> (cell.y*3+2-cell.x)) & 1);
}
vec2 stream(vec2 uv) {
  float col = floor(uv.x);
  float seed = wireHash(vec2(col,13.));
  float trail = fract((uv.y + seed*93. + uWireTime*(2.2+seed*3.8))/24.);
  float mask = glyph(uv,wireHash(floor(uv)+floor(uWireTime*1.7)*.003));
  return mask*vec2(pow(1.-trail,4.), 1.-step(.045,trail));
}
vec3 network(vec3 w, vec3 normal, float edge, float light, bool actor, float pixelHeight) {
  float detail = 1.-smoothstep(.15,.48,pixelHeight);
  float side = 1.-abs(normal.y);
  vec2 panel = vec2(abs(normal.x)>.6 ? -w.z : w.x,w.y);
  vec2 uv = mix(w.xz,panel,step(.6,side));
  vec2 tile = abs(fract(uv*.5+.5)-.5);
  vec2 grid = 1.-smoothstep(vec2(.003),vec2(.035),tile);
  float circuit = max(grid.x,grid.y)*.038 + grid.x*grid.y*.42;
  float sweep = fract((w.x+w.z)*.0125-uWireTime*.23);
  float pulse = pow(1.-sweep,10.);
  // Elevation separates rooftop paths from street level, even in a blackout.
  vec3 green = vec3(.035,1.,.51), cyan = vec3(.14,.94,.84);
  vec3 body = vec3(.003,.029,.026) + green*(.02+.04*normal.y+.024*normal.x);
  body += cyan*(detail*circuit*(.65+pulse*2.)+(.034+.051*detail)*pulse+min(.09,light*.07));
  if (side>.65) {
    vec2 code = stream(panel*vec2(1.42,1.08));
    body += (.32+.68*detail)*(green*code.x*.74 + vec3(.58,1.,.74)*code.y*.58);
  } else {
    body += green*.035*detail*wireHash(floor(uv*2.));
  }
  body += green*edge*(.58+.42*detail)*(.23+.14*normal.y+.23*pulse);
  if (actor) body = vec3(.4,1.,.76)*(.5+edge*.4+light*.1);
  return body;
}
`;
