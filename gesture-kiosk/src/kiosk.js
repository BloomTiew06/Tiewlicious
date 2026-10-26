export const CONFIG = {
  INACTIVITY_MS: 60000, // no gesture for this long turns the camera off
  WARNING_MS: 10000, // warning banner shows for the last 10 s
  HOLD_MS: 1000, // thumbs up, thumbs down and open palm must be held 1 s
  NUMBER_MS: 500, // a number sign held 0.5 s highlights that box
  FRAME_GAP_MS: 250, // a hold ends if no frame arrives within this gap
  MIN_CONFIDENCE: 0.8, // weaker predictions are ignored, not guessed
  WS_URL: 'ws://localhost:8765', // Python recogniser (MediaPipe, CNN, Decision Tree)
  DONE_RESET_MS: 20000,
  PER_PAGE: 4, // food boxes per page (2 x 2), numbered 1 to 4 so one hand can pick any of them
  LINES_PER_PAGE: 4, // order lines per page on the review screen
  SET_EXTRA: 6,
};

export const CATEGORIES = [
  { id: 'burgers', name: 'Burgers', icon: 'b1' },
  { id: 'chicken', name: 'Chicken', icon: 'c1' },
  { id: 'sides', name: 'Sides', icon: 's1' },
  { id: 'drinks', name: 'Drinks', icon: 'd1' },
  { id: 'desserts', name: 'Desserts', icon: 'e1' },
];

export const ITEMS = [
  {
    id: 'b1',
    cat: 'burgers',
    name: 'Classic Beef Burger',
    price: 12.9,
    desc: 'Beef patty, cheddar, lettuce, tomato and house sauce.',
  },
  {
    id: 'b2',
    cat: 'burgers',
    name: 'Double Ayam Burger',
    price: 14.9,
    desc: 'Two crispy chicken fillets, mayo and pickles.',
  },
  {
    id: 'b3',
    cat: 'burgers',
    name: 'Sambal Fish Burger',
    price: 11.9,
    desc: 'Battered fish fillet with mild sambal and slaw.',
  },
  {
    id: 'b4',
    cat: 'burgers',
    name: 'Satay Beef Burger',
    price: 14.5,
    desc: 'Beef patty with peanut satay sauce and cucumber.',
  },
  {
    id: 'b5',
    cat: 'burgers',
    name: 'Mushroom Swiss',
    price: 13.9,
    desc: 'Beef patty, mushrooms and Swiss cheese.',
  },
  {
    id: 'b6',
    cat: 'burgers',
    name: 'Veggie Burger',
    price: 10.9,
    desc: 'Chickpea patty, lettuce and garlic mayo.',
  },
  {
    id: 'b7',
    cat: 'burgers',
    name: 'Cheesy Chicken',
    price: 11.5,
    desc: 'Grilled chicken with double cheese.',
  },
  {
    id: 'b8',
    cat: 'burgers',
    name: 'Rendang Beef Burger',
    price: 15.9,
    desc: 'Beef patty with spicy rendang sauce.',
  },
  {
    id: 'b9',
    cat: 'burgers',
    name: 'BBQ Chicken Burger',
    price: 12.5,
    desc: 'Grilled chicken, BBQ sauce and onion rings.',
  },
  {
    id: 'b10',
    cat: 'burgers',
    name: 'Mini Burger',
    price: 7.9,
    desc: 'Small beef patty and ketchup. A good kids size.',
  },
  {
    id: 'c1',
    cat: 'chicken',
    name: 'Fried Chicken 2 pc',
    price: 13.5,
    desc: 'Two pieces of crispy fried chicken.',
  },
  {
    id: 'c2',
    cat: 'chicken',
    name: 'Spicy Wings 6 pc',
    price: 12.9,
    desc: 'Six wings in a spicy glaze.',
  },
  {
    id: 'c3',
    cat: 'chicken',
    name: 'Nuggets 9 pc',
    price: 11.0,
    desc: 'Nine nuggets with chilli or BBQ dip.',
  },
  {
    id: 'c4',
    cat: 'chicken',
    name: 'Chicken Rice Bowl',
    price: 12.5,
    desc: 'Chicken strips on fragrant rice with sambal.',
  },
  { id: 's1', cat: 'sides', name: 'Fries', price: 5.5, desc: 'Golden fries, lightly salted.' },
  { id: 's2', cat: 'sides', name: 'Curly Fries', price: 6.5, desc: 'Seasoned curly fries.' },
  { id: 's3', cat: 'sides', name: 'Coleslaw', price: 4.5, desc: 'Creamy cabbage and carrot slaw.' },
  { id: 's4', cat: 'sides', name: 'Corn Cup', price: 4.9, desc: 'Sweet corn with butter.' },
  { id: 'd1', cat: 'drinks', name: 'Iced Milo', price: 5.9, desc: 'Chilled chocolate malt drink.' },
  { id: 'd2', cat: 'drinks', name: 'Teh Tarik', price: 4.9, desc: 'Pulled milk tea, hot or iced.' },
  { id: 'd3', cat: 'drinks', name: 'Iced Lemon Tea', price: 4.5, desc: 'Black tea with lemon.' },
  { id: 'd4', cat: 'drinks', name: 'Mineral Water', price: 2.5, desc: '500 ml bottle.' },
  {
    id: 'e1',
    cat: 'desserts',
    name: 'Chocolate Sundae',
    price: 4.5,
    desc: 'Soft serve with chocolate sauce.',
  },
  {
    id: 'e2',
    cat: 'desserts',
    name: 'Apple Pie',
    price: 4.9,
    desc: 'Warm apple pie in a crisp shell.',
  },
  {
    id: 'e3',
    cat: 'desserts',
    name: 'Cendol Float',
    price: 6.5,
    desc: 'Gula melaka soft serve with cendol.',
  },
];

export const itemById = (id) => ITEMS.find((i) => i.id === id);
export const isMain = (item) => item.cat === 'burgers' || item.cat === 'chicken';
export const money = (n) => `RM\u00A0${n.toFixed(2)}`; // non-breaking space keeps "RM" with the amount
export const lineTotal = (l) => (itemById(l.itemId).price + (l.set ? CONFIG.SET_EXTRA : 0)) * l.qty;
export const cartCount = (cart) => cart.reduce((n, l) => n + l.qty, 0);
export const cartTotal = (cart) => cart.reduce((n, l) => n + lineTotal(l), 0);
export const pageCount = (cat) =>
  Math.ceil(ITEMS.filter((i) => i.cat === cat).length / CONFIG.PER_PAGE);
export const linePages = (cart) => Math.max(1, Math.ceil(cart.length / CONFIG.LINES_PER_PAGE));

export const initialState = {
  // welcome, language, consent, guide, menu, item, review, confirm, payment, done
  screen: 'welcome',
  lang: 'en', // en, ms or zh
  gestureOn: false, // camera and recogniser running
  guideReturn: 'menu',
  cat: 'burgers',
  page: 0,
  linePage: 0,
  draft: null, // item being added or changed: { itemId, qty, set, editId? }
  cart: [], // lines: { id, itemId, qty, set }
  nextId: 1,
  payMethod: null,
  orderNo: null,
  toast: null,
  cancelAsk: false, // "Cancel this order?" box is open
  langReturn: null, // screen to go back to after changing language mid-order
};

// Pop-up message. key is a text key from i18n.js; vars fill its {placeholders}.
const toast = (s, key, source, vars = {}) => ({
  ...s,
  toast: { id: Math.random(), key, vars, source },
});
const clamp = (n) => Math.max(1, Math.min(9, n));

function addDraft(s, source) {
  const d = s.draft;
  if (d.editId) {
    const cart = s.cart.map((l) => (l.id === d.editId ? { ...l, qty: d.qty, set: d.set } : l));
    return toast({ ...s, cart, draft: null, screen: 'review' }, 'orderUpdated', source);
  }
  const same = s.cart.find((l) => l.itemId === d.itemId && l.set === d.set);
  const cart = same
    ? s.cart.map((l) => (l === same ? { ...l, qty: clamp(l.qty + d.qty) } : l))
    : [...s.cart, { id: s.nextId, ...d }];
  return toast({ ...s, cart, nextId: s.nextId + 1, draft: null, screen: 'menu' }, 'added', source, {
    qty: d.qty,
    itemId: d.itemId,
  });
}

// Thumbs up and the main button on each screen both mean "yes, carry on".
function confirm(s, source) {
  switch (s.screen) {
    case 'guide':
      return { ...s, screen: s.guideReturn };
    case 'menu':
      return s.cart.length
        ? { ...s, screen: 'review', linePage: 0 }
        : toast(s, 'emptyChooseFirst', source);
    case 'item':
      return addDraft(s, source);
    case 'review':
      return s.cart.length ? { ...s, screen: 'confirm' } : s;
    case 'confirm':
      return { ...s, screen: 'payment', payMethod: null };
    case 'payment':
      return s.payMethod ? s : toast(s, 'show1or2', source);
    default:
      return s;
  }
}

// Thumbs down and the Back button on each screen.
const BACK = {
  language: 'welcome',
  consent: 'language',
  item: 'menu',
  review: 'menu',
  confirm: 'review',
  payment: 'confirm',
};
function back(s) {
  if (s.screen === 'language' && s.langReturn) {
    return { ...s, screen: s.langReturn, langReturn: null };
  }
  if (s.screen === 'menu') return { ...s, cancelAsk: true }; // leaving the menu asks first
  if (s.screen === 'guide') return { ...s, screen: s.guideReturn };
  if (s.screen === 'item' && s.draft.editId) return { ...s, screen: 'review', draft: null };
  if (s.screen === 'payment' && s.payMethod) return s;
  return BACK[s.screen] ? { ...s, screen: BACK[s.screen], draft: null } : s;
}

// The open palm only goes forward, so "next" wraps from the last page back to page 1.
function turnPage(s, step, source) {
  const key = s.screen === 'review' ? 'linePage' : s.screen === 'menu' ? 'page' : null;
  if (!key) return toast(s, 'onlyOnePage', source);
  const count = key === 'page' ? pageCount(s.cat) : linePages(s.cart);
  if (count <= 1) return toast(s, 'onlyOnePage', source);
  const page = step > 0 ? (s[key] + 1) % count : Math.max(0, s[key] - 1);
  return toast({ ...s, [key]: page }, 'pageOf', source, { p: page + 1, n: count });
}

function moveCat(s, step) {
  if (s.screen !== 'menu') return s;
  const i = CATEGORIES.findIndex((c) => c.id === s.cat);
  return { ...s, cat: CATEGORIES[(i + step + CATEGORIES.length) % CATEGORIES.length].id, page: 0 };
}

// While the cancel box is open, only its own answers work. Thumbs down closes it.
const CANCEL_BOX_ACTIONS = [
  'keepOrder',
  'cancelOrder',
  'dismissToast',
  'notice',
  'timeout',
  'reset',
];

export function reducer(s, a) {
  const p = a.payload || {};
  if (s.cancelAsk && !CANCEL_BOX_ACTIONS.includes(a.type)) {
    if (a.type === 'back') return { ...s, cancelAsk: false };
    if (a.type === 'confirm') return toast(s, 'pick1or2Cancel', a.source);
    return s;
  }
  switch (a.type) {
    case 'reset':
      return initialState;
    case 'start':
      return { ...s, screen: 'language' };
    case 'setLang':
      // mid-order: go back to where the customer was, with the order kept
      return s.langReturn
        ? { ...s, lang: p.lang, screen: s.langReturn, langReturn: null }
        : { ...s, lang: p.lang, screen: 'consent' };
    case 'openLanguage':
      return { ...s, screen: 'language', langReturn: s.screen };
    case 'askCancel':
      return { ...s, cancelAsk: true };
    case 'keepOrder':
      return { ...s, cancelAsk: false };
    case 'cancelOrder':
      return initialState; // clears the order, turns the camera off, back to the welcome screen
    case 'consent':
      return p.accept
        ? { ...s, gestureOn: true, screen: 'guide', guideReturn: 'menu' }
        : { ...s, screen: 'menu' };
    case 'activate':
      // the gesture guide shows on every activation
      return { ...s, gestureOn: true, screen: 'guide', guideReturn: s.screen };
    case 'openGuide':
      return { ...s, screen: 'guide', guideReturn: s.screen };
    case 'timeout':
      return toast(
        { ...s, gestureOn: false, screen: s.screen === 'guide' ? s.guideReturn : s.screen },
        'cameraOff',
        'system',
      );
    case 'engage':
      return toast(s, 'gesturesReady', a.source);
    case 'confirm':
      return confirm(s, a.source);
    case 'back':
      return back(s);
    case 'nextPage':
      return turnPage(s, 1, a.source);
    case 'prevPage':
      return turnPage(s, -1, a.source);
    case 'nextCat':
      return moveCat(s, 1);
    case 'prevCat':
      return moveCat(s, -1);
    case 'setCat':
      return { ...s, cat: p.cat, page: 0 };
    case 'openItem':
      return { ...s, screen: 'item', draft: { itemId: p.itemId, qty: 1, set: false } };
    case 'setQty':
      return { ...s, draft: { ...s.draft, qty: clamp(p.qty) } };
    case 'setSet':
      return { ...s, draft: { ...s.draft, set: p.set } };
    case 'editLine': {
      const l = s.cart.find((x) => x.id === p.id);
      return {
        ...s,
        screen: 'item',
        draft: { itemId: l.itemId, qty: l.qty, set: l.set, editId: l.id },
      };
    }
    case 'removeLine': {
      const cart = s.cart.filter((l) => l.id !== p.id);
      return toast(
        {
          ...s,
          cart,
          draft: null,
          screen: 'review',
          linePage: Math.min(s.linePage, linePages(cart) - 1),
        },
        'removed',
        a.source,
      );
    }
    case 'notice':
      return toast(s, p.key, a.source, p.vars);
    case 'pay':
      return { ...s, payMethod: p.method };
    case 'paid':
      return {
        ...s,
        screen: 'done',
        gestureOn: false,
        orderNo: `A${100 + Math.floor(Math.random() * 900)}`,
      };
    case 'dismissToast':
      return s.toast && s.toast.id === p.id ? { ...s, toast: null } : s;
    default:
      return s;
  }
}
