// The kiosk's settings, menu and session.
// Every touch and gesture sends an action to reducer(), which returns the next state.

/* ---------- settings ---------- */

export const CONFIG = {
  INACTIVITY_MS: 60000, // camera turns off after 60 s without a gesture
  WARNING_MS: 10000, // warning shows for the last 10 s
  HOLD_MS: 800, // how long to hold a sign
  FRAME_GAP_MS: 250, // a longer gap than this ends the hold
  SAME_AGAIN_MS: 1600, // the same sign twice in a row needs a longer hold, to avoid accidents
  REPEAT_MS: 1600, // keep holding thumbs up, thumbs down or open palm to repeat (0 = off)
  STEP_REPEAT_MS: 1600, // keep holding the number of + or − to repeat
  MIN_CONFIDENCE: 0.8, // less certain gestures are ignored
  WS_URL: 'ws://localhost:8765', // gesture_server.py
  DONE_RESET_MS: 20000, // order number screen returns to the start after 20 s
  PER_PAGE: 4, // food boxes per page, so one hand can show any number
  LINES_PER_PAGE: 4, // order lines per page on the review screen
  SET_EXTRA: 6, // price added for a set meal (RM)
};

/* ---------- menu ---------- */

export const CATEGORIES = [
  { id: 'burgers', name: 'Burgers', icon: 'b1' },
  { id: 'chicken', name: 'Chicken', icon: 'c1' },
  { id: 'sides', name: 'Sides', icon: 's1' },
  { id: 'drinks', name: 'Drinks', icon: 'd1' },
  { id: 'desserts', name: 'Desserts', icon: 'e1' },
];

// [id, name, price, description]. The first letter of the id matches the category icon.
export const ITEMS = [
  ['b1', 'Classic Beef Burger', 12.9, 'Beef patty, cheddar, lettuce, tomato and house sauce.'],
  ['b2', 'Double Ayam Burger', 14.9, 'Two crispy chicken fillets, mayo and pickles.'],
  ['b3', 'Sambal Fish Burger', 11.9, 'Battered fish fillet with mild sambal and slaw.'],
  ['b4', 'Satay Beef Burger', 14.5, 'Beef patty with peanut satay sauce and cucumber.'],
  ['b5', 'Mushroom Swiss', 13.9, 'Beef patty, mushrooms and Swiss cheese.'],
  ['b6', 'Veggie Burger', 10.9, 'Chickpea patty, lettuce and garlic mayo.'],
  ['b7', 'Cheesy Chicken', 11.5, 'Grilled chicken with double cheese.'],
  ['b8', 'Rendang Beef Burger', 15.9, 'Beef patty with spicy rendang sauce.'],
  ['b9', 'BBQ Chicken Burger', 12.5, 'Grilled chicken, BBQ sauce and onion rings.'],
  ['b10', 'Mini Burger', 7.9, 'Small beef patty and ketchup. A good kids size.'],
  ['c1', 'Fried Chicken 2 pcs', 13.5, 'Two pieces of crispy fried chicken.'],
  ['c2', 'Spicy Wings 6 pcs', 12.9, 'Six wings in a spicy glaze.'],
  ['c3', 'Nuggets 9 pcs', 11.0, 'Nine nuggets with chilli or BBQ dip.'],
  ['c4', 'Chicken Rice Bowl', 12.5, 'Chicken strips on fragrant rice with sambal.'],
  ['s1', 'Fries', 5.5, 'Golden fries, lightly salted.'],
  ['s2', 'Curly Fries', 6.5, 'Seasoned curly fries.'],
  ['s3', 'Coleslaw', 4.5, 'Creamy cabbage and carrot slaw.'],
  ['s4', 'Corn Cup', 4.9, 'Sweet corn with butter.'],
  ['d1', 'Iced Milo', 5.9, 'Chilled chocolate malt drink.'],
  ['d2', 'Teh Tarik', 4.9, 'Pulled milk tea, hot or iced.'],
  ['d3', 'Iced Lemon Tea', 4.5, 'Black tea with lemon.'],
  ['d4', 'Mineral Water', 2.5, '500 ml bottle.'],
  ['e1', 'Chocolate Sundae', 4.5, 'Soft serve with chocolate sauce.'],
  ['e2', 'Apple Pie', 4.9, 'Warm apple pie in a crisp shell.'],
  ['e3', 'Cendol Float', 6.5, 'Gula melaka soft serve with cendol.'],
].map(([id, name, price, desc]) => ({
  id,
  cat: CATEGORIES.find((c) => c.icon[0] === id[0]).id,
  name,
  price,
  desc,
}));

/* ---------- prices, totals and pages ---------- */

export const itemById = (id) => ITEMS.find((i) => i.id === id);
// Burgers and chicken can be made a set meal
export const isMain = (item) => item.cat === 'burgers' || item.cat === 'chicken';
export const money = (n) => `RM\u00A0${n.toFixed(2)}`; // \u00A0 keeps RM and the price on one line
export const lineTotal = (l) => (itemById(l.itemId).price + (l.set ? CONFIG.SET_EXTRA : 0)) * l.qty;
export const cartCount = (cart) => cart.reduce((n, l) => n + l.qty, 0);
export const cartTotal = (cart) => cart.reduce((n, l) => n + lineTotal(l), 0);
export const pageCount = (cat) =>
  Math.ceil(ITEMS.filter((i) => i.cat === cat).length / CONFIG.PER_PAGE);
export const linePages = (cart) => Math.max(1, Math.ceil(cart.length / CONFIG.LINES_PER_PAGE));

/* ---------- session ---------- */

export const initialState = {
  // welcome, language, consent, guide, menu, item, review, confirm, payment, done
  screen: 'welcome',
  lang: 'en', // en, ms or zh
  setup: false, // true until a language is chosen; screens then show all three languages
  gestureOn: false, // camera and recogniser running
  consented: false, // already agreed to the camera in this order
  consentReturn: null, // screen to return to after the camera question
  guideReturn: 'menu', // screen to return to after the gesture guide
  cat: 'burgers',
  page: 0,
  linePage: 0,
  draft: null, // item on the item screen: { itemId, qty, set, editId? }
  cart: [], // lines: { id, itemId, qty, set }
  nextId: 1,
  payMethod: null,
  orderNo: null,
  toast: null,
  cancelAsk: false, // "Cancel this order?" box is open
  langReturn: null, // screen to return to after changing language mid-order
};

// Show a pop-up message. key is its text in i18n.js; vars fill the {placeholders}.
const toast = (s, key, source, vars = {}) => ({
  ...s,
  toast: { id: Math.random(), key, vars, source },
});
// Keep a quantity between 1 and 9
const clamp = (n) => Math.max(1, Math.min(9, n));

// Add the item to the order, or update the line being edited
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

// Thumbs up, or the main button of the screen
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

// Thumbs down, or the Back button of the screen
const BACK = {
  item: 'menu',
  review: 'menu',
  confirm: 'review',
  payment: 'confirm',
};
function back(s) {
  if (s.screen === 'language') {
    if (s.langReturn) return { ...s, screen: s.langReturn, langReturn: null };
    // with gestures: back to the guide; with touch: back to the start
    return s.gestureOn ? { ...s, screen: 'guide', guideReturn: 'language' } : initialState;
  }
  if (s.screen === 'consent') {
    return s.setup ? initialState : { ...s, screen: s.consentReturn, consentReturn: null };
  }
  if (s.screen === 'menu') return { ...s, cancelAsk: true }; // ask before leaving the menu
  // first guide: back to the camera question, camera off again
  if (s.screen === 'guide' && s.setup) {
    return { ...s, screen: 'consent', gestureOn: false, consented: false };
  }
  if (s.screen === 'guide') return { ...s, screen: s.guideReturn };
  if (s.screen === 'item' && s.draft.editId) return { ...s, screen: 'review', draft: null };
  if (s.screen === 'payment' && s.payMethod) return s;
  return BACK[s.screen] ? { ...s, screen: BACK[s.screen], draft: null } : s;
}

// Next or previous page. Next wraps to page 1, because the open palm only goes forward.
function turnPage(s, step, source) {
  const key = s.screen === 'review' ? 'linePage' : s.screen === 'menu' ? 'page' : null;
  if (!key) return toast(s, 'onlyOnePage', source);
  const count = key === 'page' ? pageCount(s.cat) : linePages(s.cart);
  if (count <= 1) return toast(s, 'onlyOnePage', source);
  const page = step > 0 ? (s[key] + 1) % count : Math.max(0, s[key] - 1);
  return toast({ ...s, [key]: page }, 'pageOf', source, { p: page + 1, n: count });
}

// Next or previous category
function moveCat(s, step) {
  if (s.screen !== 'menu') return s;
  const i = CATEGORIES.findIndex((c) => c.id === s.cat);
  return { ...s, cat: CATEGORIES[(i + step + CATEGORIES.length) % CATEGORIES.length].id, page: 0 };
}

// The only actions allowed while the "Cancel this order?" box is open
const CANCEL_BOX_ACTIONS = [
  'keepOrder',
  'cancelOrder',
  'dismissToast',
  'notice',
  'timeout',
  'reset',
];

// Takes the current state and an action, returns the next state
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
      // touch: choose a language next; gestures: ask about the camera first
      return { ...s, setup: true, screen: p.gestures ? 'consent' : 'language' };
    case 'setLang':
      // mid-order: return to the same screen with the order kept
      return s.langReturn
        ? { ...s, lang: p.lang, screen: s.langReturn, langReturn: null }
        : { ...s, lang: p.lang, setup: false, screen: 'menu' };
    case 'openLanguage':
      return { ...s, screen: 'language', langReturn: s.screen };
    case 'askCancel':
      return { ...s, cancelAsk: true };
    case 'keepOrder':
      return { ...s, cancelAsk: false };
    case 'cancelOrder':
      return initialState; // clears the order and turns the camera off
    case 'consent': {
      // next is the language at the start, or the order when asked mid-order
      const next = s.setup ? 'language' : s.consentReturn;
      if (p.accept) {
        return {
          ...s,
          gestureOn: true,
          consented: true,
          screen: 'guide',
          guideReturn: next,
          consentReturn: null,
        };
      }
      return { ...s, screen: next, consentReturn: null };
    }
    case 'activate':
      // turn gestures on mid-order: ask about the camera only if not agreed yet
      return s.consented
        ? { ...s, gestureOn: true, screen: 'guide', guideReturn: s.screen }
        : { ...s, screen: 'consent', consentReturn: s.screen };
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
