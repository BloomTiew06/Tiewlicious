import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react';
import {
  IconAlertTriangle,
  IconCamera,
  IconCameraOff,
  IconCash,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconCreditCard,
  IconHandFinger,
  IconHandGrab,
  IconHandStop,
  IconHandTwoFingers,
  IconHelpCircle,
  IconLanguage,
  IconX,
  IconMinus,
  IconPencil,
  IconPlus,
  IconShieldLock,
  IconShoppingBag,
  IconThumbDown,
  IconThumbUp,
  IconTrash,
} from '@tabler/icons-react';
import {
  CATEGORIES,
  CONFIG,
  ITEMS,
  cartCount,
  cartTotal,
  initialState,
  isMain,
  itemById,
  lineTotal,
  money,
  linePages,
  pageCount,
  reducer,
} from './kiosk.js';
import { inputSource, useGestures } from './useGestures.js';
import FoodArt from './FoodArt.jsx';
import { LANGS, categoryName, itemDesc, itemName, makeT } from './i18n.js';
import './App.css';

const W = 1080; // kiosk screen size, same as the Figma frames
const H = 1920;

// Gestures in the order the guide and the bottom bar list them.
// Their text lives in i18n.js as guide_<key> and guide_<key>_how.
const GUIDE = [
  { key: 'number', Icon: IconHandTwoFingers },
  { key: 'thumbs_up', Icon: IconThumbUp },
  { key: 'thumbs_down', Icon: IconThumbDown },
  { key: 'fist', Icon: IconHandGrab },
  { key: 'open_palm', Icon: IconHandStop },
];
const ICON = Object.fromEntries(GUIDE.map((g) => [g.key, g.Icon]));

// Bottom reference: all five gestures are always listed in this order, with
// what each one does on the current screen. [text key, text key while a box is highlighted]
// A gesture with no text does nothing on that screen and is shown faded.
const GESTURE_ORDER = ['number', 'thumbs_up', 'thumbs_down', 'fist', 'open_palm'];
const HINTS = {
  guide: { thumbs_up: ['startOrdering'], thumbs_down: ['close'] },
  menu: {
    number: ['pickFood'],
    thumbs_up: ['reviewOrder', 'openIt'],
    thumbs_down: ['cancelOrder', 'cancel'],
    fist: ['categories'],
    open_palm: ['nextPage'],
  },
  'menu:cat': {
    number: ['pickCategory'],
    thumbs_up: ['', 'showIt'],
    thumbs_down: ['backToFood', 'cancel'],
    fist: ['backToFood'],
    open_palm: ['pick5'],
  },
  item: {
    number: ['pickOption'],
    thumbs_up: ['addToOrder', 'pressIt'],
    thumbs_down: ['back', 'cancel'],
  },
  review: {
    number: ['pickLine'],
    thumbs_up: ['placeOrder', 'changeIt'],
    thumbs_down: ['moreFood', 'cancel'],
    open_palm: ['nextPage'],
  },
  confirm: { thumbs_up: ['goToPayment'], thumbs_down: ['changeOrder'] },
  language: {
    number: ['pickLanguage'],
    thumbs_up: ['', 'pressIt'],
    thumbs_down: ['back', 'cancel'],
  },
  // the "Cancel this order?" box
  cancel: {
    number: ['pick1or2'],
    thumbs_up: ['', 'pressIt'],
    thumbs_down: ['keepOrdering', 'cancel'],
  },
  payment: {
    number: ['pick1or2'],
    thumbs_up: ['', 'payThisWay'],
    thumbs_down: ['back', 'cancel'],
  },
};

// { lang, t }: the chosen language and its text lookup, shared with every component.
const LangCtx = createContext({ lang: 'en', t: makeT('en') });
const useLang = () => useContext(LangCtx);

// { zone, focus }: which numbered boxes are active and which one is highlighted.
// null while gestures are off, so no numbers show.
const FocusCtx = createContext(null);

export default function App() {
  const [state, rawDispatch] = useReducer(reducer, initialState);
  // one entry point for touch and gesture (shared action-mapping layer)
  const dispatch = useCallback((a) => rawDispatch({ source: inputSource(), ...a }), []);
  const kioskRef = useRef(null);
  const screenKey = [
    state.screen,
    state.cat,
    state.page,
    state.linePage,
    state.payMethod,
    state.cancelAsk,
  ].join('|');
  const g = useGestures({
    on: state.gestureOn,
    dispatch,
    kioskRef,
    screenKey,
    zoneLock: state.cancelAsk ? 'dialog' : null,
  });
  const barScreen = state.cancelAsk
    ? 'cancel'
    : g.zone === 'cat'
      ? `${state.screen}:cat`
      : state.screen;
  const scale = useFitScale();
  const Screen = SCREENS[state.screen];
  const lang = useMemo(() => ({ lang: state.lang, t: makeT(state.lang) }), [state.lang]);
  useEffect(() => {
    document.documentElement.lang = state.lang;
  }, [state.lang]);

  return (
    <LangCtx.Provider value={lang}>
      <div className="stage">
        <div className="frame" style={{ width: W * scale, height: H * scale }}>
          <div
            ref={kioskRef}
            className={`kiosk ${state.gestureOn ? 'gestures' : ''}`}
            style={{ transform: `scale(${scale})` }}
          >
            <FocusCtx.Provider value={state.gestureOn ? { zone: g.zone, focus: g.focus } : null}>
              <TopBar state={state} dispatch={dispatch} />
              <main className="body" key={state.screen}>
                <Screen state={state} dispatch={dispatch} />
              </main>
              {state.cancelAsk && <CancelBox state={state} dispatch={dispatch} />}
            </FocusCtx.Provider>
            {state.gestureOn && <GestureBar screen={barScreen} g={g} />}
            {g.warn && <TimeoutBanner seconds={g.warn} />}
            <Toast toast={state.toast} dispatch={dispatch} />
          </div>
        </div>
      </div>
    </LangCtx.Provider>
  );
}

function useFitScale() {
  const fit = () => Math.min((window.innerWidth - 32) / W, (window.innerHeight - 40) / H, 1);
  const [scale, setScale] = useState(fit);
  useEffect(() => {
    const onResize = () => setScale(fit());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return scale;
}

/* ---------- shared pieces ---------- */

// num: the number shown in the top-left corner; that number sign highlights this box.
// zone: numbers only work in the active zone ("main", or "cat" after a fist).
// repeat: stays highlighted after a press so thumbs up can press it again (+ and −).
function Btn({
  kind = 'secondary',
  className = '',
  num,
  zone = 'main',
  repeat,
  children,
  ...rest
}) {
  const sel = useContext(FocusCtx);
  const { t } = useLang();
  const live = sel && num != null && sel.zone === zone;
  const focused = live && sel.focus === num;
  return (
    <button
      type="button"
      className={`btn ${kind} ${className} ${focused ? 'focused' : ''}`}
      data-num={num}
      data-zone={num != null ? zone : undefined}
      data-repeat={repeat ? '' : undefined}
      {...rest}
    >
      {live && <span className="num">{num}</span>}
      {focused && (
        <span className="press-tip">
          <IconThumbUp size={30} /> {t('toPress')}
        </span>
      )}
      {children}
    </button>
  );
}

// Label for things reached by a gesture instead of by number
const GestureTag = ({ Icon, children }) => (
  <span className="gesture-tag">
    <Icon size={30} /> {children}
  </span>
);

function HoldTag({ show, gesture = 'thumbs_up' }) {
  const { t } = useLang();
  if (!show) return null;
  const Icon = ICON[gesture];
  return (
    <span className="hold-tag">
      {t('or')} <Icon size={32} />
    </span>
  );
}

// Top bar during an order: change language, gesture help (or turn gestures on), cancel order.
function TopBar({ state, dispatch }) {
  const { t, lang } = useLang();
  const ordering = !['welcome', 'language', 'consent', 'done'].includes(state.screen);
  const paying = state.screen === 'payment' && state.payMethod;
  const short = LANGS.find((l) => l.id === lang).short;
  return (
    <header className="topbar">
      <div className="logo">
        <span>T</span> Tiewlicious
      </div>
      {ordering && !paying && (
        <div className="topbar-right">
          <Btn
            kind="ghost"
            aria-label={t('changeLanguage')}
            onClick={() => dispatch({ type: 'openLanguage' })}
          >
            <IconLanguage size={40} /> {short}
          </Btn>
          {state.gestureOn ? (
            state.screen !== 'guide' && (
              <Btn kind="ghost" onClick={() => dispatch({ type: 'openGuide' })}>
                <IconHelpCircle size={40} /> {t('gestureRef')}
              </Btn>
            )
          ) : (
            <Btn kind="gesture" onClick={() => dispatch({ type: 'activate' })}>
              <IconHandStop size={40} /> {t('activate')}
            </Btn>
          )}
          <Btn kind="danger" onClick={() => dispatch({ type: 'askCancel' })}>
            <IconX size={40} /> {t('cancelOrder')}
          </Btn>
        </div>
      )}
    </header>
  );
}

// "Cancel this order?" Asked first so a stray tap or thumbs down never loses an order.
function CancelBox({ state, dispatch }) {
  const { t } = useLang();
  const n = cartCount(state.cart);
  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="cancel-title">
      <div className="dialog">
        <span className="badge-icon warn">
          <IconX size={110} stroke={2} />
        </span>
        <h1 id="cancel-title">{t('cancelTitle')}</h1>
        <p className="lead">
          {n ? t('cancelBody', { items: t('items', { n }) }) : t('cancelBodyEmpty')}
        </p>
        <div className="stack">
          <Btn
            kind="danger-solid xl"
            num={1}
            zone="dialog"
            onClick={() => dispatch({ type: 'cancelOrder' })}
          >
            {t('cancelYes')}
          </Btn>
          <Btn
            kind="secondary xl"
            num={2}
            zone="dialog"
            onClick={() => dispatch({ type: 'keepOrder' })}
          >
            {t('cancelNo')}
            <HoldTag show={state.gestureOn} gesture="thumbs_down" />
          </Btn>
        </div>
      </div>
    </div>
  );
}

// Bottom dock while gestures are on: camera view, then the gesture reference.
function GestureBar({ screen, g }) {
  const { t } = useLang();
  const hints = HINTS[screen] ?? {};
  const range = screen === 'menu:cat' ? '1–5' : '1–4';
  return (
    <div className="dock">
      <CameraPreview g={g} />
      <div className="dock-hints">
        {GESTURE_ORDER.map((key) => {
          const [idle = '', focused] = hints[key] ?? [];
          const textKey = g.focus != null && focused ? focused : idle;
          const text = textKey ? t(textKey) : '';
          const active = g.hold === key;
          const Icon = ICON[key];
          return (
            <div key={key} className={`hint ${active ? 'active' : ''} ${text ? '' : 'unused'}`}>
              <span className="hint-icon">
                {key === 'number' ? <b>{g.shownNumber ?? range}</b> : <Icon size={40} />}
                {active && <Ring progress={g.progress} size={76} stroke={6} />}
              </span>
              <span className="hint-name">{t(`g_${key}`)}</span>
              <span className="hint-does">{text || t('notUsed')}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// Mirror view of the gesture camera so people can see whether their hand is in frame.
// The picture comes from the Python recogniser, so it shows exactly what the
// model sees. Nothing is recorded or stored.
function CameraPreview({ g }) {
  const { t } = useLang();
  const waiting = !g.connected || !g.preview;
  return (
    <div
      className={`cam-preview ${g.hand ? 'seen' : ''} ${waiting ? 'waiting' : ''}`}
      aria-label="Camera view"
    >
      {g.preview && <img className="feed" src={g.preview} alt="" />}
      {waiting && (
        <div className="cam-waiting">
          <IconCameraOff size={44} />
          {import.meta.env.VITE_DEMO
            ? t('noCameraPreview')
            : g.connected
              ? t('startingCamera')
              : t('connectingCamera')}
        </div>
      )}
      <div className="frame-guide" />
      {g.box && (
        <div
          className="hand-box"
          style={{
            left: `${(1 - g.box[0] - g.box[2]) * 100}%`,
            top: `${g.box[1] * 100}%`,
            width: `${g.box[2] * 100}%`,
            height: `${g.box[3] * 100}%`,
          }}
        />
      )}
      <span className="cam-tag">
        <IconCamera size={18} /> {t('notRecorded')}
      </span>
      {!waiting && (
        <span className="cam-status">
          {g.hand ? (
            <>
              <IconCheck size={20} stroke={3} /> {t('handSeen')}
            </>
          ) : (
            t('holdHandBox')
          )}
        </span>
      )}
    </div>
  );
}

function Ring({ progress, size, stroke = 7 }) {
  const rad = (size - stroke) / 2;
  const c = 2 * Math.PI * rad;
  return (
    <svg className="ring" width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      <circle cx={size / 2} cy={size / 2} r={rad} strokeWidth={stroke} className="ring-track" />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={rad}
        strokeWidth={stroke}
        className="ring-fill"
        strokeDasharray={c}
        strokeDashoffset={c * (1 - progress)}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
      />
    </svg>
  );
}

function Toast({ toast, dispatch }) {
  const { t, lang } = useLang();
  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => dispatch({ type: 'dismissToast', payload: { id: toast.id } }), 2600);
    return () => clearTimeout(t);
  }, [toast, dispatch]);
  if (!toast) return null;
  const vars = { ...toast.vars };
  if (vars.itemId) vars.name = itemName(itemById(vars.itemId), lang);
  return (
    <div className="toast" role="status" key={toast.id}>
      {t(toast.key, vars)}
      {toast.source !== 'system' && (
        <small>{t(toast.source === 'gesture' ? 'byGesture' : 'byTouch')}</small>
      )}
    </div>
  );
}

function TimeoutBanner({ seconds }) {
  const { t } = useLang();
  return (
    <div className="timeout" role="alert">
      <IconAlertTriangle size={56} />
      <div>
        <strong>{t('timeoutTitle', { s: seconds })}</strong>
        {t('timeoutBody')}
      </div>
    </div>
  );
}

function BackBtn({ state, dispatch, children }) {
  const { t } = useLang();
  return (
    <Btn onClick={() => dispatch({ type: 'back' })}>
      <IconChevronLeft size={48} /> {children ?? t('back')}
      <HoldTag show={state.gestureOn} gesture="thumbs_down" />
    </Btn>
  );
}

/* ---------- screens ---------- */

// Shown before a language is chosen, so the main lines appear in all three.
function Welcome({ dispatch }) {
  return (
    <button type="button" className="screen welcome" onClick={() => dispatch({ type: 'start' })}>
      <FoodArt id="b2" className="welcome-food" label="Double Ayam Burger" />
      <h1>Order here</h1>
      <p className="welcome-other">Pesan di sini · 在此点餐</p>
      <span className="welcome-cta">Tap the screen to start</span>
      <p className="welcome-other small">Sentuh skrin untuk mula · 轻触屏幕开始</p>
      <p className="note">
        <IconCamera size={36} /> The camera stays off until you choose to use gestures.
      </p>
    </button>
  );
}

// Malaysia's three main languages. The choice translates every screen after this one.
function Language({ dispatch }) {
  const { t } = useLang();
  return (
    <section className="screen center">
      <span className="badge-icon">
        <IconLanguage size={130} stroke={1.6} />
      </span>
      <h1>{t('chooseLanguage')}</h1>
      <p className="lead">{t('chooseLanguageOther')}</p>
      <div className="stack">
        {LANGS.map((l, i) => (
          <Btn
            key={l.id}
            kind="lang xl"
            num={i + 1}
            onClick={() => dispatch({ type: 'setLang', payload: { lang: l.id } })}
          >
            <span className="lang-name">{l.name}</span>
            <span className="lang-hint">{l.hint}</span>
          </Btn>
        ))}
      </div>
      <Btn kind="link" onClick={() => dispatch({ type: 'back' })}>
        <IconChevronLeft size={40} /> Back · Kembali · 返回
      </Btn>
    </section>
  );
}

// Asked before the camera turns on (proposal 3.2 and 3.6)
function Consent({ dispatch }) {
  const { t } = useLang();
  return (
    <section className="screen center">
      <span className="badge-icon">
        <IconHandStop size={140} stroke={1.6} />
      </span>
      <h1>{t('consentTitle')}</h1>
      <p className="lead">{t('consentLead')}</p>
      <div className="privacy">
        <IconShieldLock size={56} />
        <p>{t('consentPrivacy')}</p>
      </div>
      <div className="stack">
        <Btn
          kind="gesture xl"
          onClick={() => dispatch({ type: 'consent', payload: { accept: true } })}
        >
          <IconCamera size={52} /> {t('yesGestures')}
        </Btn>
        <Btn
          kind="secondary xl"
          onClick={() => dispatch({ type: 'consent', payload: { accept: false } })}
        >
          <IconHandFinger size={52} /> {t('noTouch')}
        </Btn>
      </div>
      <Btn kind="link" onClick={() => dispatch({ type: 'back' })}>
        <IconLanguage size={40} /> {t('changeLanguage')}
      </Btn>
    </section>
  );
}

// Shown on every activation and from the Gesture Reference button
function Guide({ state, dispatch }) {
  const { t } = useLang();
  return (
    <section className="screen">
      <h1>{t('guideTitle')}</h1>
      <p className="lead">{t('guideLead')}</p>
      <ul className="guide">
        {GUIDE.map(({ key, Icon }) => (
          <li key={key}>
            <span className="guide-icon">
              <Icon size={72} stroke={1.8} />
            </span>
            <span>
              <strong>{t(`guide_${key}`)}</strong>
              {t(`guide_${key}_how`)}
            </span>
          </li>
        ))}
      </ul>
      <Btn kind="primary xl" className="push" onClick={() => dispatch({ type: 'confirm' })}>
        {state.cart.length ? t('backToMyOrder') : t('startOrdering')}
        <HoldTag show={state.gestureOn} />
      </Btn>
    </section>
  );
}

function Menu({ state, dispatch }) {
  const { t, lang } = useLang();
  const sel = useContext(FocusCtx);
  const catMode = sel?.zone === 'cat';
  const items = ITEMS.filter((i) => i.cat === state.cat);
  const shown = items.slice(state.page * CONFIG.PER_PAGE, (state.page + 1) * CONFIG.PER_PAGE);
  const pages = pageCount(state.cat);
  const n = cartCount(state.cart);
  return (
    <section className={`menu ${catMode ? 'cat-mode' : ''}`}>
      <nav className="rail">
        <GestureTag Icon={IconHandGrab}>{catMode ? t('pickRange') : t('fistTag')}</GestureTag>
        {CATEGORIES.map((c, i) => (
          <Btn
            key={c.id}
            num={i + 1}
            zone="cat"
            kind={`cat ${c.id === state.cat ? 'current' : ''}`}
            onClick={() => dispatch({ type: 'setCat', payload: { cat: c.id } })}
          >
            <FoodArt id={c.icon} label={categoryName(c, lang)} />
            {categoryName(c, lang)}
          </Btn>
        ))}
      </nav>
      <div className="menu-main">
        <div className="menu-head">
          <h1>
            {categoryName(
              CATEGORIES.find((c) => c.id === state.cat),
              lang,
            )}
          </h1>
          <span>{t('pageOf', { p: state.page + 1, n: pages })}</span>
        </div>
        <div
          className={`grid ${CONFIG.PER_PAGE > 6 ? 'dense' : CONFIG.PER_PAGE > 4 ? 'mid' : ''}`}
          style={{ gridTemplateRows: `repeat(${Math.ceil(CONFIG.PER_PAGE / 2)}, minmax(0, 1fr))` }}
          key={`${state.cat}${state.page}`}
        >
          {shown.map((item, i) => (
            <Btn
              key={item.id}
              kind="card"
              num={i + 1}
              onClick={() => dispatch({ type: 'openItem', payload: { itemId: item.id } })}
            >
              <FoodArt id={item.id} label={itemName(item, lang)} />
              <span className="card-name">{itemName(item, lang)}</span>
              <span className="price">{money(item.price)}</span>
            </Btn>
          ))}
        </div>
        <div className="pager">
          <Btn
            kind="round"
            aria-label={t('previousPage')}
            disabled={state.page === 0}
            onClick={() => dispatch({ type: 'prevPage' })}
          >
            <IconChevronLeft size={56} />
          </Btn>
          <GestureTag Icon={IconHandStop}>{t('palmNextPage')}</GestureTag>
          <Btn
            kind="round"
            aria-label={t('nextPage')}
            disabled={state.page >= pages - 1}
            onClick={() => dispatch({ type: 'nextPage' })}
          >
            <IconChevronRight size={56} />
          </Btn>
        </div>
      </div>
      <div className="cart-bar">
        <span>
          <IconShoppingBag size={56} />
          {n ? (
            <>
              {t('items', { n })}, <strong>{money(cartTotal(state.cart))}</strong>
            </>
          ) : (
            t('orderEmpty')
          )}
        </span>
        <Btn kind="primary" disabled={!n} onClick={() => dispatch({ type: 'confirm' })}>
          {t('reviewOrder')} <HoldTag show={state.gestureOn && n > 0} />
        </Btn>
      </div>
    </section>
  );
}

function Item({ state, dispatch }) {
  const { t, lang } = useLang();
  const d = state.draft;
  const item = itemById(d.itemId);
  const total = (item.price + (d.set ? CONFIG.SET_EXTRA : 0)) * d.qty;
  // number the boxes in screen order: meal options, then − and +
  let next = 1;
  const nums = {
    alaCarte: isMain(item) ? next++ : null,
    set: isMain(item) ? next++ : null,
    less: next++,
    more: next++,
  };
  const removing = d.editId && d.qty === 1;
  return (
    <section className="screen">
      <div className="hero">
        <FoodArt id={item.id} label={itemName(item, lang)} />
      </div>
      <h1>{itemName(item, lang)}</h1>
      <p className="lead">{itemDesc(item, lang)}</p>
      {isMain(item) && (
        <div className="stack">
          {[false, true].map((set) => (
            <Btn
              key={String(set)}
              num={set ? nums.set : nums.alaCarte}
              kind={`choice ${d.set === set ? 'on' : ''}`}
              onClick={() => dispatch({ type: 'setSet', payload: { set } })}
            >
              <span className="check">{d.set === set && <IconCheck size={40} stroke={3} />}</span>
              <span className="grow">{set ? t('setOption') : t('alaCarte')}</span>
              {set ? `+ ${money(CONFIG.SET_EXTRA)}` : ''}
            </Btn>
          ))}
        </div>
      )}
      <div className="qty">
        <strong>{t('quantity')}</strong>
        <Btn
          kind="round"
          num={nums.less}
          repeat
          aria-label={removing ? t('removeFromOrder') : t('oneLess')}
          disabled={d.qty <= 1 && !removing}
          onClick={() =>
            dispatch(
              removing
                ? { type: 'removeLine', payload: { id: d.editId } }
                : { type: 'setQty', payload: { qty: d.qty - 1 } },
            )
          }
        >
          {removing ? <IconTrash size={52} /> : <IconMinus size={56} />}
        </Btn>
        <output>{d.qty}</output>
        <Btn
          kind="round"
          num={nums.more}
          repeat
          aria-label={t('oneMore')}
          disabled={d.qty >= 9}
          onClick={() => dispatch({ type: 'setQty', payload: { qty: d.qty + 1 } })}
        >
          <IconPlus size={56} />
        </Btn>
      </div>
      <div className="actions">
        <BackBtn state={state} dispatch={dispatch} />
        <Btn kind="primary grow" onClick={() => dispatch({ type: 'confirm' })}>
          {d.editId ? t('update') : t('add')} · {money(total)} <HoldTag show={state.gestureOn} />
        </Btn>
      </div>
    </section>
  );
}

function Review({ state, dispatch }) {
  const { t, lang } = useLang();
  const n = cartCount(state.cart);
  const pages = linePages(state.cart);
  const page = Math.min(state.linePage, pages - 1);
  const lines = state.cart.slice(page * CONFIG.LINES_PER_PAGE, (page + 1) * CONFIG.LINES_PER_PAGE);
  return (
    <section className="screen">
      <div className="menu-head">
        <h1>{t('yourOrder')}</h1>
        {pages > 1 && <span>{t('pageOf', { p: page + 1, n: pages })}</span>}
      </div>
      <div className="lines">
        {lines.map((l, i) => {
          const item = itemById(l.itemId);
          return (
            <Btn
              key={l.id}
              kind="line"
              num={i + 1}
              onClick={() => dispatch({ type: 'editLine', payload: { id: l.id } })}
            >
              <FoodArt id={item.id} label={itemName(item, lang)} />
              <span className="grow">
                <strong>
                  {l.qty} × {itemName(item, lang)}
                </strong>
                {isMain(item) && <small>{l.set ? t('setWith') : t('alaCarte')}</small>}
                <b>{money(lineTotal(l))}</b>
              </span>
              <span className="change">
                <IconPencil size={36} /> {t('change')}
              </span>
            </Btn>
          );
        })}
        {!n && <p className="lead">{t('orderEmpty')}</p>}
      </div>
      {pages > 1 && (
        <div className="pager">
          <Btn
            kind="round"
            aria-label={t('previousPage')}
            disabled={page === 0}
            onClick={() => dispatch({ type: 'prevPage' })}
          >
            <IconChevronLeft size={56} />
          </Btn>
          <GestureTag Icon={IconHandStop}>{t('palmNextPage')}</GestureTag>
          <Btn
            kind="round"
            aria-label={t('nextPage')}
            disabled={page >= pages - 1}
            onClick={() => dispatch({ type: 'nextPage' })}
          >
            <IconChevronRight size={56} />
          </Btn>
        </div>
      )}
      <div className="total">
        <span>
          {t('total')} · {t('items', { n })}
        </span>
        <strong>{money(cartTotal(state.cart))}</strong>
      </div>
      <div className="actions">
        <BackBtn state={state} dispatch={dispatch}>
          {t('moreFood')}
        </BackBtn>
        <Btn kind="primary grow" disabled={!n} onClick={() => dispatch({ type: 'confirm' })}>
          {t('placeOrder')} <HoldTag show={state.gestureOn} />
        </Btn>
      </div>
    </section>
  );
}

// Second step before paying. Survey respondents trusted gestures least for confirming a purchase.
function Confirm({ state, dispatch }) {
  const { t } = useLang();
  return (
    <section className="screen center">
      <div className="panel">
        <span className="eyebrow">{t('step2of2')}</span>
        <h1>{t('readyToPay')}</h1>
        <p className="big-money">{money(cartTotal(state.cart))}</p>
        <p className="lead">{t('stillChange')}</p>
      </div>
      <div className="stack">
        <Btn kind="primary xl" onClick={() => dispatch({ type: 'confirm' })}>
          <IconCheck size={56} /> {t('yesPayment')} <HoldTag show={state.gestureOn} />
        </Btn>
        <Btn kind="secondary xl" onClick={() => dispatch({ type: 'back' })}>
          {t('noChange')} <HoldTag show={state.gestureOn} gesture="thumbs_down" />
        </Btn>
      </div>
    </section>
  );
}

// Payment is simulated in the prototype
function Payment({ state, dispatch }) {
  const { t } = useLang();
  useEffect(() => {
    if (!state.payMethod) return undefined;
    const t = setTimeout(
      () => dispatch({ type: 'paid' }),
      state.payMethod === 'card' ? 3500 : 1000,
    );
    return () => clearTimeout(t);
  }, [state.payMethod, dispatch]);

  if (state.payMethod) {
    return (
      <section className="screen center">
        <h1>{state.payMethod === 'card' ? t('tapCard') : t('sending')}</h1>
        <p className="big-money">{money(cartTotal(state.cart))}</p>
      </section>
    );
  }
  return (
    <section className="screen center">
      <h1>{t('howPay')}</h1>
      <p className="big-money">{money(cartTotal(state.cart))}</p>
      <div className="pay-options">
        <Btn
          kind="pay"
          num={1}
          onClick={() => dispatch({ type: 'pay', payload: { method: 'card' } })}
        >
          <IconCreditCard size={120} stroke={1.5} />
          <strong>{t('cardEwallet')}</strong>
          {t('payHere')}
        </Btn>
        <Btn
          kind="pay"
          num={2}
          onClick={() => dispatch({ type: 'pay', payload: { method: 'counter' } })}
        >
          <IconCash size={120} stroke={1.5} />
          <strong>{t('payCounter')}</strong>
          {t('cashCard')}
        </Btn>
      </div>
      <div className="actions">
        <BackBtn state={state} dispatch={dispatch} />
      </div>
    </section>
  );
}

// Order number is visual only, so no one needs to hear it called
function Done({ state, dispatch }) {
  const { t } = useLang();
  const [left, setLeft] = useState(CONFIG.DONE_RESET_MS / 1000);
  useEffect(() => {
    const t = setInterval(() => setLeft((s) => s - 1), 1000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (left <= 0) dispatch({ type: 'reset' });
  }, [left, dispatch]);
  return (
    <section className="screen center">
      <span className="badge-icon done">
        <IconCheck size={120} stroke={3} />
      </span>
      <h1>{t('orderPlaced')}</h1>
      <p className="lead">{t('yourNumber')}</p>
      <p className="order-no">{state.orderNo}</p>
      <p className="lead">{state.payMethod === 'counter' ? t('doneCounter') : t('doneCard')}</p>
      <Btn onClick={() => dispatch({ type: 'reset' })}>{t('finish', { s: Math.max(0, left) })}</Btn>
    </section>
  );
}

const SCREENS = {
  welcome: Welcome,
  language: Language,
  consent: Consent,
  guide: Guide,
  menu: Menu,
  item: Item,
  review: Review,
  confirm: Confirm,
  payment: Payment,
  done: Done,
};
