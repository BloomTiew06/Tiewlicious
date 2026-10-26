// Flat food illustrations, one per menu item, drawn in a 200 x 200 box.

const C = {
  bun: '#E9A23B',
  bunShade: '#C9822A',
  bunHi: '#F6C470',
  seed: '#FFF4D6',
  beef: '#6B3A26',
  beefDark: '#4E2818',
  crispy: '#E0A041',
  crispyDark: '#B9761F',
  crispyHi: '#F2C46A',
  grilled: '#D9A066',
  grill: '#8A5226',
  fish: '#F2C46A',
  fishDark: '#D49A3A',
  veg: '#A39A52',
  vegSpeck: '#5E8F33',
  cheddar: '#FFC22E',
  swiss: '#FBE6A2',
  swissHole: '#E6C66A',
  lettuce: '#5BAA4A',
  tomato: '#D7402B',
  tomatoSeed: '#F49A7E',
  pickle: '#7FA34A',
  pickleHi: '#B5D27A',
  onion: '#F7EDF6',
  onionLine: '#C79BC7',
  cucumber: '#C9E6AE',
  cucumberRim: '#4F8A3A',
  mushroom: '#9A6A48',
  mushroomDark: '#6E4630',
  mayo: '#FFF3D0',
  sambal: '#C6301E',
  peanut: '#B86A26',
  rendang: '#6E2412',
  bbq: '#6B2A14',
  ketchup: '#C8231A',
  slaw: '#F4F1E2',
  slawGreen: '#8DBF5A',
  carrot: '#F08A2C',
  fry: '#FFD45C',
  fryDark: '#E8B53A',
  red: '#C2361F',
  redDark: '#9E2B18',
  white: '#FFFFFF',
  bone: '#F7EBD5',
  glaze: '#C2421E',
  glazeHi: '#E8743F',
  sesame: '#FFF1D6',
  rice: '#FBF7EC',
  riceGrain: '#E2D9C6',
  bowl: '#0F5C4C',
  bowlBand: '#DCEFE8',
  glass: '#E4F1F6',
  glassLine: '#A9C4D1',
  ice: '#FFFFFF',
  milo: '#6B3F22',
  teh: '#C99A62',
  foam: '#F3E3C8',
  lemonTea: '#B8641C',
  lemon: '#F6D53B',
  lemonRim: '#D9B000',
  water: '#D5ECF9',
  cap: '#2F6FB2',
  label: '#3E8FD8',
  vanilla: '#FFF6E5',
  vanillaShade: '#F1E2C6',
  choc: '#5A2E1A',
  cherry: '#C8102E',
  pastry: '#E2A55C',
  pastryDark: '#B97A35',
  apple: '#F1CF73',
  cendol: '#4FA83D',
  gula: '#7A4A1E',
  coconut: '#FBF7EE',
  corn: '#FFD23F',
  cornDark: '#E8B520',
  butter: '#FFF0A8',
  shadow: 'rgba(0,0,0,0.10)',
};

const Shadow = ({ y = 182, rx = 70 }) => <ellipse cx="100" cy={y} rx={rx} ry="8" fill={C.shadow} />;
const range = (n) => Array.from({ length: n }, (_, i) => i);

/* ---------- burgers: stacked layers ---------- */

const BW = 150;
const BL = 100 - BW / 2;
const BR = 100 + BW / 2;
const spread = (n, pad = 14, w = BW) =>
  range(n).map((i) => 100 - w / 2 + pad + (i * (w - 2 * pad)) / (n - 1));

// wavy-bottomed strip, used for lettuce and sauces
function wavy(y, h, n = 8, x0 = BL - 8, x1 = BR + 8) {
  const step = (x1 - x0) / n;
  let d = `M${x0} ${y} H${x1}`;
  for (let i = n; i > 0; i--) {
    const xa = x0 + i * step;
    d += ` Q${xa - step / 2} ${y + h + 5} ${xa - step} ${y + h - 2}`;
  }
  return `${d} Z`;
}

const sauce = (color) => [6, (y) => <path d={wavy(y, 4, 12, BL + 2, BR - 2)} fill={color} />];

// [height, draw(top y)]
const LAYER = {
  bunTop: [
    52,
    (y) => (
      <g>
        <path
          d={`M${BL - 4} ${y + 52} C${BL - 4} ${y - 8} ${BR + 4} ${y - 8} ${BR + 4} ${y + 52} Z`}
          fill={C.bun}
        />
        <path
          d={`M${BL + 18} ${y + 22} C${BL + 30} ${y + 6} ${BL + 60} ${y + 2} ${BL + 78} ${y + 4}`}
          stroke={C.bunHi}
          strokeWidth="6"
          strokeLinecap="round"
          fill="none"
        />
        {[
          [70, 18],
          [96, 12],
          [124, 18],
          [84, 32],
          [112, 30],
          [140, 34],
          [58, 36],
        ].map(([x, dy]) => (
          <ellipse
            key={x}
            cx={x}
            cy={y + dy}
            rx="5"
            ry="2.6"
            fill={C.seed}
            transform={`rotate(-20 ${x} ${y + dy})`}
          />
        ))}
      </g>
    ),
  ],
  bunBottom: [
    24,
    (y) => (
      <path
        d={`M${BL - 4} ${y} H${BR + 4} C${BR + 4} ${y + 30} ${BL - 4} ${y + 30} ${BL - 4} ${y} Z`}
        fill={C.bunShade}
      />
    ),
  ],
  beef: [
    22,
    (y) => (
      <g>
        <rect x={BL} y={y} width={BW} height="22" rx="11" fill={C.beef} />
        {spread(7, 16).map((x, i) => (
          <circle key={x} cx={x} cy={y + (i % 2 ? 8 : 14)} r="2.4" fill={C.beefDark} />
        ))}
      </g>
    ),
  ],
  crispy: [
    24,
    (y) => (
      <g>
        <rect x={BL - 6} y={y + 3} width={BW + 12} height="18" rx="9" fill={C.crispy} />
        {spread(11, 4, BW + 12).map((x) => (
          <circle key={`t${x}`} cx={x} cy={y + 5} r="5.5" fill={C.crispy} />
        ))}
        {spread(11, 8, BW + 12).map((x) => (
          <circle key={`b${x}`} cx={x} cy={y + 19} r="5.5" fill={C.crispy} />
        ))}
        {spread(9, 14).map((x, i) => (
          <circle key={`c${x}`} cx={x} cy={y + (i % 2 ? 10 : 15)} r="2" fill={C.crispyDark} />
        ))}
      </g>
    ),
  ],
  grilled: [
    20,
    (y) => (
      <g>
        <rect x={BL} y={y} width={BW} height="20" rx="10" fill={C.grilled} />
        {spread(5, 22).map((x) => (
          <line
            key={x}
            x1={x - 9}
            y1={y + 16}
            x2={x + 9}
            y2={y + 4}
            stroke={C.grill}
            strokeWidth="4"
            strokeLinecap="round"
          />
        ))}
      </g>
    ),
  ],
  fish: [
    22,
    (y) => (
      <g>
        <rect x={BL + 6} y={y} width={BW - 12} height="22" rx="7" fill={C.fish} />
        {spread(8, 18).map((x, i) => (
          <circle key={x} cx={x} cy={y + (i % 2 ? 7 : 15)} r="2" fill={C.fishDark} />
        ))}
      </g>
    ),
  ],
  veg: [
    22,
    (y) => (
      <g>
        <rect x={BL} y={y} width={BW} height="22" rx="11" fill={C.veg} />
        {spread(8, 16).map((x, i) => (
          <circle key={x} cx={x} cy={y + (i % 2 ? 8 : 14)} r="2.2" fill={C.vegSpeck} />
        ))}
      </g>
    ),
  ],
  cheddar: [
    7,
    (y) => (
      <path
        d={`M${BL - 2} ${y} H${BR + 2} V${y + 6} H${BR - 22} l-5 11 l-5 -11 H${100 + 8} l-6 14 l-6 -14 H${BL + 36} l-5 10 l-5 -10 H${BL - 2} Z`}
        fill={C.cheddar}
      />
    ),
  ],
  swiss: [
    8,
    (y) => (
      <g>
        <path
          d={`M${BL - 2} ${y} H${BR + 2} V${y + 7} H${BR - 30} l-6 10 l-6 -10 H${BL + 50} l-5 9 l-5 -9 H${BL - 2} Z`}
          fill={C.swiss}
        />
        {[BL + 22, 96, BR - 14].map((x) => (
          <ellipse key={x} cx={x} cy={y + 4} rx="5" ry="2.2" fill={C.swissHole} />
        ))}
      </g>
    ),
  ],
  lettuce: [10, (y) => <path d={wavy(y, 9)} fill={C.lettuce} />],
  tomato: [
    9,
    (y) => (
      <g>
        {[BL + 4, 100 + 4].map((x) => (
          <g key={x}>
            <rect x={x} y={y} width="68" height="9" rx="4" fill={C.tomato} />
            {[16, 34, 52].map((dx) => (
              <circle key={dx} cx={x + dx} cy={y + 4.5} r="1.8" fill={C.tomatoSeed} />
            ))}
          </g>
        ))}
      </g>
    ),
  ],
  pickles: [
    7,
    (y) => (
      <g>
        {spread(4, 22).map((x) => (
          <g key={x}>
            <ellipse cx={x} cy={y + 3.5} rx="14" ry="4" fill={C.pickle} />
            <ellipse cx={x} cy={y + 3.5} rx="8" ry="1.8" fill={C.pickleHi} />
          </g>
        ))}
      </g>
    ),
  ],
  onion: [
    7,
    (y) => (
      <g>
        {spread(3, 30).map((x) => (
          <ellipse
            key={x}
            cx={x}
            cy={y + 3.5}
            rx="22"
            ry="3.5"
            fill={C.onion}
            stroke={C.onionLine}
            strokeWidth="2"
          />
        ))}
      </g>
    ),
  ],
  onionRings: [
    16,
    (y) => (
      <g>
        {[BL + 10, 100, BR - 10].map((x) => (
          <ellipse
            key={x}
            cx={x}
            cy={y + 8}
            rx="16"
            ry="7"
            fill="none"
            stroke={C.crispy}
            strokeWidth="6"
          />
        ))}
      </g>
    ),
  ],
  cucumber: [
    7,
    (y) => (
      <g>
        {spread(4, 20).map((x) => (
          <ellipse
            key={x}
            cx={x}
            cy={y + 3.5}
            rx="15"
            ry="4"
            fill={C.cucumber}
            stroke={C.cucumberRim}
            strokeWidth="2"
          />
        ))}
      </g>
    ),
  ],
  mushrooms: [
    13,
    (y) => (
      <g>
        {spread(5, 16).map((x, i) => (
          <path
            key={x}
            d={`M${x - 15} ${y + 13} C${x - 15} ${y - 2 + (i % 2) * 3} ${x + 15} ${y - 2 + (i % 2) * 3} ${x + 15} ${y + 13} Z`}
            fill={i % 2 ? C.mushroomDark : C.mushroom}
          />
        ))}
      </g>
    ),
  ],
  slaw: [
    10,
    (y) => (
      <g>
        <rect x={BL + 2} y={y} width={BW - 4} height="10" rx="5" fill={C.slaw} />
        {spread(10, 10).map((x, i) => (
          <line
            key={x}
            x1={x - 5}
            y1={y + (i % 2 ? 3 : 7)}
            x2={x + 4}
            y2={y + (i % 2 ? 6 : 3)}
            stroke={i % 3 ? C.slawGreen : C.carrot}
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        ))}
      </g>
    ),
  ],
  mayo: sauce(C.mayo),
  sambal: sauce(C.sambal),
  peanut: sauce(C.peanut),
  rendang: sauce(C.rendang),
  bbq: sauce(C.bbq),
  ketchup: sauce(C.ketchup),
};

// layers listed top to bottom, like reading a burger
function Burger({ layers, scale = 1 }) {
  const parts = [...layers].reverse();
  const total = parts.reduce((n, name) => n + LAYER[name][0] - 2, 0);
  let y = Math.min(176, 100 + total / 2 + 6);
  const bottom = y;
  const drawn = parts.map((name, i) => {
    y -= LAYER[name][0] - 2;
    return <g key={i}>{LAYER[name][1](y)}</g>;
  });
  return (
    <g transform={`translate(100 ${bottom}) scale(${scale}) translate(-100 ${-bottom})`}>
      <Shadow y={bottom + 6} rx={78} />
      {drawn}
    </g>
  );
}

/* ---------- chicken ---------- */

function Drumstick({ x, y, r }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${r})`}>
      <rect x="-6" y="10" width="12" height="32" rx="5" fill={C.bone} />
      <circle cx="-7" cy="44" r="8" fill={C.bone} />
      <circle cx="7" cy="44" r="8" fill={C.bone} />
      <path
        d="M0 20 C-28 16 -38 -16 -28 -38 C-18 -58 18 -58 28 -38 C38 -16 28 16 0 20 Z"
        fill={C.crispy}
      />
      {range(12).map((i) => {
        const a = (i / 12) * Math.PI * 2;
        return (
          <circle key={i} cx={Math.cos(a) * 29} cy={-16 + Math.sin(a) * 33} r="6" fill={C.crispy} />
        );
      })}
      {[
        [-12, -30],
        [10, -20],
        [-4, -6],
        [14, -40],
        [-16, -8],
      ].map(([cx, cy]) => (
        <circle key={cx} cx={cx} cy={cy} r="3.4" fill={C.crispyDark} />
      ))}
      <ellipse cx="-10" cy="-34" rx="6" ry="10" fill={C.crispyHi} transform="rotate(20 -10 -34)" />
    </g>
  );
}

function PaperBoat({ top = 128, children }) {
  return (
    <g>
      <Shadow y={184} rx={66} />
      {children}
      <path d={`M36 ${top} H164 L150 180 H50 Z`} fill={C.red} />
      {[60, 84, 108, 132].map((x) => (
        <path key={x} d={`M${x} ${top} h10 l-2 ${180 - top} h-10 Z`} fill={C.white} opacity="0.9" />
      ))}
      <rect x="32" y={top - 6} width="136" height="10" rx="4" fill={C.redDark} />
    </g>
  );
}

const FriedChicken2 = () => (
  <PaperBoat top={140}>
    <Drumstick x={76} y={62} r={-158} />
    <Drumstick x={126} y={66} r={160} />
  </PaperBoat>
);

function Wing({ x, y, r }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${r})`}>
      <path
        d="M-20 0 C-20 -13 -5 -15 1 -9 C8 -16 22 -11 20 2 C18 13 -18 13 -20 0 Z"
        fill={C.glaze}
      />
      <ellipse cx="-8" cy="-5" rx="6" ry="3" fill={C.glazeHi} />
      {[
        [-12, 4],
        [4, -4],
        [12, 4],
        [-2, 6],
      ].map(([cx, cy]) => (
        <ellipse key={cx} cx={cx} cy={cy} rx="1.8" ry="1" fill={C.sesame} />
      ))}
    </g>
  );
}

const Wings6 = () => (
  <PaperBoat top={142}>
    {[
      [100, 70, -10],
      [80, 96, 15],
      [120, 96, -15],
      [60, 124, 10],
      [100, 122, -5],
      [140, 124, 12],
    ].map(([x, y, r]) => (
      <Wing key={`${x}${y}`} x={x} y={y} r={r} />
    ))}
  </PaperBoat>
);

function Nugget({ x, y, r = 0 }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${r})`}>
      <path
        d="M-17 -2 C-19 -14 -5 -17 2 -14 C14 -17 21 -7 18 3 C17 13 4 16 -5 13 C-14 12 -16 6 -17 -2 Z"
        fill={C.crispy}
      />
      <path
        d="M-11 -6 C-8 -11 0 -12 5 -10"
        stroke={C.crispyHi}
        strokeWidth="3"
        strokeLinecap="round"
        fill="none"
      />
      {[
        [-8, 4],
        [6, -2],
        [10, 7],
        [-2, 9],
      ].map(([cx, cy]) => (
        <circle key={cx} cx={cx} cy={cy} r="1.8" fill={C.crispyDark} />
      ))}
    </g>
  );
}

const Nuggets9 = () => (
  <g>
    <Shadow y={182} rx={78} />
    <rect x="22" y="150" width="156" height="26" rx="10" fill={C.red} />
    <rect x="22" y="150" width="156" height="8" rx="4" fill={C.redDark} />
    {[
      [46, 140, -8],
      [82, 142, 6],
      [118, 140, -4],
      [154, 142, 10],
      [62, 116, 8],
      [100, 114, -6],
      [138, 116, 4],
      [80, 90, -10],
      [118, 88, 8],
    ].map(([x, y, r]) => (
      <Nugget key={`${x}${y}`} x={x} y={y} r={r} />
    ))}
    <g>
      <path d="M140 66 H176 L172 92 H144 Z" fill={C.white} stroke={C.glassLine} strokeWidth="2" />
      <ellipse cx="158" cy="68" rx="17" ry="5" fill={C.sambal} />
    </g>
  </g>
);

const RiceBowl = () => (
  <g>
    <Shadow y={182} rx={66} />
    <path d="M30 108 C34 30 166 30 170 108 Z" fill={C.rice} stroke={C.riceGrain} strokeWidth="3" />
    {range(24).map((i) => {
      const x = 46 + (i % 8) * 16 + (Math.floor(i / 8) % 2) * 8;
      const y = 56 + Math.floor(i / 8) * 16;
      return (
        <ellipse
          key={i}
          cx={x}
          cy={y}
          rx="3.6"
          ry="1.7"
          fill={C.riceGrain}
          transform={`rotate(${((i * 37) % 60) - 30} ${x} ${y})`}
        />
      );
    })}
    {[
      [96, 74, -16],
      [114, 88, -8],
      [92, 96, -12],
    ].map(([x, y, r]) => (
      <g key={`${x}${y}`} transform={`rotate(${r} ${x} ${y})`}>
        <rect x={x - 22} y={y - 7} width="44" height="14" rx="7" fill={C.crispy} />
        <circle cx={x - 10} cy={y - 1} r="2" fill={C.crispyDark} />
        <circle cx={x + 8} cy={y + 3} r="2" fill={C.crispyDark} />
      </g>
    ))}
    <path d="M48 92 C42 76 64 70 70 84 C74 94 56 100 48 92 Z" fill={C.sambal} />
    {[146, 152].map((x, i) => (
      <ellipse
        key={x}
        cx={x}
        cy={80 + i * 12}
        rx="11"
        ry="5"
        fill={C.cucumber}
        stroke={C.cucumberRim}
        strokeWidth="2"
      />
    ))}
    <path d="M26 106 H174 C174 152 142 178 100 178 C58 178 26 152 26 106 Z" fill={C.bowl} />
    <path d="M36 126 H164" stroke={C.bowlBand} strokeWidth="5" strokeDasharray="10 8" />
    <rect x="22" y="102" width="156" height="8" rx="4" fill="#0B4A3D" />
  </g>
);

/* ---------- sides ---------- */

function Carton({ children }) {
  return (
    <g>
      <Shadow y={182} rx={56} />
      {children}
      <path d="M46 92 H154 L140 178 H60 Z" fill={C.red} />
      <path
        d="M46 92 C64 106 82 110 100 110 C118 110 136 106 154 92"
        fill="none"
        stroke={C.redDark}
        strokeWidth="5"
      />
      <circle cx="100" cy="140" r="16" fill={C.cheddar} />
      <text
        x="100"
        y="147"
        textAnchor="middle"
        fontSize="20"
        fontWeight="800"
        fill={C.red}
        fontFamily="sans-serif"
      >
        T
      </text>
    </g>
  );
}

const Fries = () => (
  <Carton>
    {[54, 66, 78, 90, 102, 114, 126, 138].map((x, i) => (
      <rect
        key={x}
        x={x}
        y={30 + (i % 3) * 12}
        width="12"
        height="90"
        rx="3"
        fill={i % 2 ? C.fry : C.fryDark}
        transform={`rotate(${(i - 3.5) * 4} ${x + 6} 120)`}
      />
    ))}
  </Carton>
);

const CurlyFries = () => (
  <Carton>
    {[
      [62, 54],
      [92, 40],
      [122, 52],
      [76, 74],
      [108, 70],
      [140, 76],
    ].map(([x, y], i) => (
      <path
        key={i}
        d={`M${x - 14} ${y + 30} c-8 -10 4 -22 12 -14 c8 8 -6 18 -10 8 c-4 -10 10 -20 18 -10 c8 10 -4 20 -8 10 c-4 -12 12 -20 18 -8`}
        fill="none"
        stroke={i % 2 ? C.fryDark : C.crispy}
        strokeWidth="7"
        strokeLinecap="round"
      />
    ))}
  </Carton>
);

function Cup({ fill = C.white, band = C.red, children }) {
  return (
    <g>
      <Shadow y={182} rx={56} />
      {children}
      <path d="M44 96 H156 L142 178 H58 Z" fill={fill} stroke={C.glassLine} strokeWidth="2" />
      <path d="M48 120 H152 L149 138 H51 Z" fill={band} />
    </g>
  );
}

const Coleslaw = () => (
  <Cup band={C.slawGreen}>
    <path d="M46 98 C50 64 150 64 154 98 Z" fill={C.slaw} />
    {range(14).map((i) => {
      const x = 58 + (i % 7) * 14;
      const y = 80 + Math.floor(i / 7) * 10;
      return (
        <line
          key={i}
          x1={x - 6}
          y1={y + (i % 2 ? 3 : -3)}
          x2={x + 6}
          y2={y + (i % 2 ? -3 : 3)}
          stroke={i % 3 ? C.slawGreen : C.carrot}
          strokeWidth="3.4"
          strokeLinecap="round"
        />
      );
    })}
  </Cup>
);

const CornCup = () => (
  <Cup band={C.red}>
    <path d="M46 98 C50 62 150 62 154 98 Z" fill={C.corn} />
    {range(22).map((i) => {
      const x = 58 + (i % 8) * 12 + (Math.floor(i / 8) % 2) * 6;
      const y = 92 - Math.floor(i / 8) * 9;
      return (
        <rect
          key={i}
          x={x - 4.5}
          y={y - 4}
          width="9"
          height="8"
          rx="3"
          fill={i % 3 ? C.cornDark : C.corn}
          stroke={C.cornDark}
          strokeWidth="1"
        />
      );
    })}
    <rect
      x="86"
      y="62"
      width="26"
      height="14"
      rx="4"
      fill={C.butter}
      transform="rotate(-8 99 69)"
    />
  </Cup>
);

/* ---------- drinks ---------- */

function Ice({ cubes }) {
  return cubes.map(([x, y, r]) => (
    <rect
      key={`${x}${y}`}
      x={x}
      y={y}
      width="22"
      height="20"
      rx="5"
      fill={C.ice}
      opacity="0.75"
      transform={`rotate(${r} ${x + 11} ${y + 10})`}
    />
  ));
}

const IcedMilo = () => (
  <g>
    <Shadow y={182} rx={50} />
    <rect
      x="112"
      y="18"
      width="9"
      height="74"
      rx="4"
      fill={C.lettuce}
      transform="rotate(14 116 55)"
    />
    <path d="M56 50 H144 L132 178 H68 Z" fill={C.glass} />
    <path d="M60 72 H140 L132 172 H68 Z" fill={C.milo} />
    <Ice
      cubes={[
        [70, 76, 10],
        [98, 72, -8],
        [114, 90, 14],
      ]}
    />
    <path d="M56 50 H144 L132 178 H68 Z" fill="none" stroke={C.glassLine} strokeWidth="3" />
    <rect x="50" y="44" width="100" height="8" rx="4" fill={C.glassLine} />
  </g>
);

const TehTarik = () => (
  <g>
    <Shadow y={182} rx={56} />
    <path d="M140 92 C172 92 172 150 140 150" fill="none" stroke={C.glassLine} strokeWidth="9" />
    <rect x="54" y="62" width="92" height="116" rx="12" fill={C.glass} />
    <rect x="58" y="88" width="84" height="86" rx="9" fill={C.teh} />
    <path d="M58 70 H142 V92 C128 98 116 88 100 94 C84 100 72 90 58 94 Z" fill={C.foam} />
    {[
      [72, 78],
      [94, 74],
      [118, 80],
      [132, 74],
    ].map(([x, y]) => (
      <circle key={x} cx={x} cy={y} r="3" fill={C.white} />
    ))}
    <rect
      x="54"
      y="62"
      width="92"
      height="116"
      rx="12"
      fill="none"
      stroke={C.glassLine}
      strokeWidth="3"
    />
  </g>
);

const LemonTea = () => (
  <g>
    <Shadow y={182} rx={44} />
    <path d="M66 36 H134 L126 178 H74 Z" fill={C.glass} />
    <path d="M68 60 H132 L126 172 H74 Z" fill={C.lemonTea} />
    <Ice
      cubes={[
        [76, 66, 12],
        [100, 84, -10],
        [82, 110, 6],
      ]}
    />
    <path d="M66 36 H134 L126 178 H74 Z" fill="none" stroke={C.glassLine} strokeWidth="3" />
    <g transform="translate(134 44)">
      <circle r="22" fill={C.lemonRim} />
      <circle r="18" fill={C.lemon} />
      {range(6).map((i) => (
        <line
          key={i}
          x1="0"
          y1="0"
          x2={Math.cos((i * Math.PI) / 3) * 16}
          y2={Math.sin((i * Math.PI) / 3) * 16}
          stroke={C.white}
          strokeWidth="2"
        />
      ))}
    </g>
  </g>
);

const Water = () => (
  <g>
    <Shadow y={182} rx={36} />
    <rect x="86" y="20" width="28" height="18" rx="4" fill={C.cap} />
    <path
      d="M88 38 H112 C112 52 132 56 132 76 V170 C132 176 128 180 122 180 H78 C72 180 68 176 68 170 V76 C68 56 88 52 88 38 Z"
      fill={C.water}
      stroke={C.glassLine}
      strokeWidth="3"
    />
    <rect x="68" y="104" width="64" height="40" fill={C.label} />
    <path
      d="M78 124 c6 -6 12 6 18 0 s12 6 18 0 s12 6 14 2"
      fill="none"
      stroke={C.white}
      strokeWidth="3"
    />
    <rect x="74" y="60" width="8" height="34" rx="4" fill={C.white} opacity="0.6" />
  </g>
);

/* ---------- desserts ---------- */

const Sundae = () => (
  <g>
    <Shadow y={182} rx={50} />
    <path
      d="M60 64 C52 40 82 26 100 34 C118 26 148 40 140 64 C150 70 148 90 136 96 H64 C52 90 50 70 60 64 Z"
      fill={C.vanilla}
    />
    <path d="M66 72 C82 82 118 82 134 72" fill="none" stroke={C.vanillaShade} strokeWidth="4" />
    <path
      d="M62 62 C72 50 84 58 92 50 C102 42 112 56 122 48 C132 42 140 54 140 62 C134 70 128 64 124 76 C120 66 112 74 106 70 C100 80 94 66 88 74 C82 66 74 76 70 66 C66 72 62 70 62 62 Z"
      fill={C.choc}
    />
    <circle cx="104" cy="30" r="9" fill={C.cherry} />
    <path d="M104 22 C106 12 114 8 120 8" stroke={C.cucumberRim} strokeWidth="3" fill="none" />
    <path d="M52 96 H148 L134 168 H66 Z" fill={C.glass} stroke={C.glassLine} strokeWidth="3" />
    <path d="M58 104 H142 L136 136 H64 Z" fill={C.vanillaShade} />
    <path d="M60 116 H140 L138 126 H62 Z" fill={C.choc} />
    <rect x="80" y="166" width="40" height="14" rx="4" fill={C.glassLine} />
  </g>
);

const ApplePie = () => (
  <g>
    <Shadow y={182} rx={74} />
    <rect x="30" y="78" width="140" height="70" rx="16" fill={C.pastry} />
    {[56, 82, 108, 134].map((x) => (
      <path key={x} d={`M${x} 96 l10 10`} stroke={C.apple} strokeWidth="7" strokeLinecap="round" />
    ))}
    {[56, 82, 108, 134].map((x) => (
      <path
        key={`s${x}`}
        d={`M${x} 96 l10 10`}
        stroke={C.pastryDark}
        strokeWidth="2"
        strokeLinecap="round"
        opacity="0.5"
      />
    ))}
    {range(9).map((i) => (
      <circle key={i} cx={40 + i * 15} cy="80" r="5" fill={C.pastryDark} />
    ))}
    <path d="M24 120 H176 L168 178 H32 Z" fill={C.red} />
    <path d="M24 120 H176" stroke={C.redDark} strokeWidth="6" />
    <text
      x="100"
      y="158"
      textAnchor="middle"
      fontSize="22"
      fontWeight="800"
      fill={C.white}
      fontFamily="sans-serif"
    >
      HOT
    </text>
  </g>
);

const CendolFloat = () => (
  <g>
    <Shadow y={182} rx={46} />
    <path
      d="M66 46 C60 24 88 12 100 22 C112 12 140 24 134 46 C142 54 134 66 124 66 H76 C66 66 58 54 66 46 Z"
      fill={C.vanilla}
    />
    <path
      d="M70 52 C84 46 92 58 104 50 C116 44 124 54 132 50"
      fill="none"
      stroke={C.gula}
      strokeWidth="6"
      strokeLinecap="round"
    />
    <path d="M62 64 H138 L130 178 H70 Z" fill={C.glass} />
    <path d="M65 70 H135 L132 128 H68 Z" fill={C.coconut} />
    <path d="M68 128 H132 L130 172 H70 Z" fill={C.gula} />
    {range(12).map((i) => {
      const x = 76 + (i % 4) * 16;
      const y = 84 + Math.floor(i / 4) * 14;
      return (
        <path
          key={i}
          d={`M${x} ${y} q6 ${i % 2 ? -5 : 5} 12 0`}
          stroke={C.cendol}
          strokeWidth="5"
          strokeLinecap="round"
          fill="none"
        />
      );
    })}
    <path d="M62 64 H138 L130 178 H70 Z" fill="none" stroke={C.glassLine} strokeWidth="3" />
  </g>
);

/* ---------- item id -> picture ---------- */

const ART = {
  b1: () => <Burger layers={['bunTop', 'lettuce', 'tomato', 'cheddar', 'beef', 'bunBottom']} />,
  b2: () => (
    <Burger
      layers={['bunTop', 'mayo', 'lettuce', 'pickles', 'crispy', 'mayo', 'crispy', 'bunBottom']}
    />
  ),
  b3: () => <Burger layers={['bunTop', 'slaw', 'sambal', 'fish', 'bunBottom']} />,
  b4: () => <Burger layers={['bunTop', 'onion', 'cucumber', 'peanut', 'beef', 'bunBottom']} />,
  b5: () => <Burger layers={['bunTop', 'mushrooms', 'swiss', 'beef', 'bunBottom']} />,
  b6: () => <Burger layers={['bunTop', 'mayo', 'tomato', 'lettuce', 'veg', 'bunBottom']} />,
  b7: () => <Burger layers={['bunTop', 'onion', 'cheddar', 'cheddar', 'grilled', 'bunBottom']} />,
  b8: () => <Burger layers={['bunTop', 'lettuce', 'rendang', 'beef', 'bunBottom']} />,
  b9: () => <Burger layers={['bunTop', 'onionRings', 'bbq', 'grilled', 'bunBottom']} />,
  b10: () => <Burger layers={['bunTop', 'ketchup', 'beef', 'bunBottom']} scale={0.72} />,
  c1: FriedChicken2,
  c2: Wings6,
  c3: Nuggets9,
  c4: RiceBowl,
  s1: Fries,
  s2: CurlyFries,
  s3: Coleslaw,
  s4: CornCup,
  d1: IcedMilo,
  d2: TehTarik,
  d3: LemonTea,
  d4: Water,
  e1: Sundae,
  e2: ApplePie,
  e3: CendolFloat,
};

export default function FoodArt({ id, className = '', label }) {
  const Art = ART[id] || ART.b1;
  return (
    <svg className={`art ${className}`} viewBox="0 0 200 200" role="img" aria-label={label}>
      <Art />
    </svg>
  );
}
