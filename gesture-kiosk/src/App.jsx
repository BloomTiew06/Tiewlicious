import {
  createContext,
  useCallback,
  useContext,
  useEffect,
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
import './App.css';

const W = 1080; // kiosk screen size, same as the Figma frames
const H = 1920;

const GUIDE = [
  {
    key: 'number',
    Icon: IconHandTwoFingers,
    does: 'Highlight a box',
    how: 'Show 1, 2, 3 or 4 fingers. Each box has its number in the corner',
  },
  {
    key: 'thumbs_up',
    Icon: IconThumbUp,
    does: 'Press it',
    how: 'Hold a thumbs up for 1 second. With nothing highlighted it presses the main button',
  },
  {
    key: 'thumbs_down',
    Icon: IconThumbDown,
    does: 'Cancel or go back',
    how: 'Hold a thumbs down for 1 second. It clears the highlight first',
  },
  {
    key: 'fist',
    Icon: IconHandGrab,
    does: 'Change food category',
    how: 'Hold a fist for 1 second. The categories get numbers 1 to 5 (open palm is 5)',
  },
  {
    key: 'open_palm',
    Icon: IconHandStop,
    does: 'More food',
    how: 'Hold an open palm for 1 second for the next page. After the last page it goes back to page 1',
  },
];
const ICON = Object.fromEntries(GUIDE.map((g) => [g.key, g.Icon]));

// Gestures shown in the bottom bar for each screen
// Bottom reference: all five gestures are always listed in this order, with
// what each one does on the current screen. [text, text while a box is highlighted]
// A gesture with no text does nothing on that screen and is shown faded.
const GESTURE_ORDER = ['number', 'thumbs_up', 'thumbs_down', 'fist', 'open_palm'];
const HINTS = {
  guide: { thumbs_up: ['Start ordering'], thumbs_down: ['Close'] },
  menu: {
    number: ['Pick food'],
    thumbs_up: ['Review order', 'Open it'],
    thumbs_down: ['', 'Cancel'],
    fist: ['Categories'],
    open_palm: ['Next page'],
  },
  'menu:cat': {
    number: ['Pick category'],
    thumbs_up: ['', 'Show it'],
    thumbs_down: ['Back to food', 'Cancel'],
    fist: ['Back to food'],
    open_palm: ['Pick 5'],
  },
  item: {
    number: ['Pick an option'],
    thumbs_up: ['Add to order', 'Press it'],
    thumbs_down: ['Back', 'Cancel'],
  },
  review: {
    number: ['Pick a line'],
    thumbs_up: ['Place order', 'Change it'],
    thumbs_down: ['More food', 'Cancel'],
    open_palm: ['Next page'],
  },
  confirm: { thumbs_up: ['Go to payment'], thumbs_down: ['Change order'] },
  payment: {
    number: ['Pick 1 or 2'],
    thumbs_up: ['', 'Pay this way'],
    thumbs_down: ['Back', 'Cancel'],
  },
};
const GESTURE_NAME = {
  number: 'Numbers',
  thumbs_up: 'Thumbs up',
  thumbs_down: 'Thumbs down',
  fist: 'Fist',
  open_palm: 'Open palm',
};

// { zone, focus }: which numbered boxes are active and which one is highlighted.
// null while gestures are off, so no numbers show.
const FocusCtx = createContext(null);

export default function App() {
  const [state, rawDispatch] = useReducer(reducer, initialState);
  // one entry point for touch and gesture (shared action-mapping layer)
  const dispatch = useCallback((a) => rawDispatch({ source: inputSource(), ...a }), []);
  const kioskRef = useRef(null);
  const screenKey = [state.screen, state.cat, state.page, state.linePage, state.payMethod].join(
    '|',
  );
  const g = useGestures({ on: state.gestureOn, dispatch, kioskRef, screenKey });
  const scale = useFitScale();
  const Screen = SCREENS[state.screen];

  return (
    <div className="stage">
      <div className="frame" style={{ width: W * scale, height: H * scale }}>
        <div
          ref={kioskRef}
          className={`kiosk ${state.gestureOn ? 'gestures' : ''}`}
          style={{ transform: `scale(${scale})` }}
        >
          <FocusCtx.Provider value={state.gestureOn ? { zone: g.zone, focus: g.focus } : null}>
            <TopBar state={state} dispatch={dispatch} g={g} />
            <main className="body" key={state.screen}>
              <Screen state={state} dispatch={dispatch} />
            </main>
          </FocusCtx.Provider>
          {state.gestureOn && (
            <GestureBar screen={g.zone === 'cat' ? `${state.screen}:cat` : state.screen} g={g} />
          )}
          {g.warn && <TimeoutBanner seconds={g.warn} />}
          <Toast toast={state.toast} dispatch={dispatch} />
        </div>
      </div>
    </div>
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
          <IconThumbUp size={30} /> to press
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
  if (!show) return null;
  const Icon = ICON[gesture];
  return (
    <span className="hold-tag">
      or <Icon size={32} />
    </span>
  );
}

function TopBar({ state, dispatch, g }) {
  const showControls = !['welcome', 'consent', 'done'].includes(state.screen);
  return (
    <header className="topbar">
      <div className="logo">
        <span>T</span> Tiewlicious
      </div>
      {showControls && (
        <div className="topbar-right">
          <div className={`cam ${state.gestureOn ? 'on' : ''}`}>
            {state.gestureOn ? <IconCamera size={36} /> : <IconCameraOff size={36} />}
            {state.gestureOn
              ? !g.connected
                ? 'Connecting…'
                : g.hand
                  ? 'Hand seen'
                  : 'Show your hand'
              : 'Gestures off'}
          </div>
          {state.gestureOn ? (
            state.screen !== 'guide' && (
              <Btn kind="ghost" onClick={() => dispatch({ type: 'openGuide' })}>
                <IconHelpCircle size={40} /> Gesture Reference
              </Btn>
            )
          ) : (
            <Btn kind="gesture" onClick={() => dispatch({ type: 'activate' })}>
              <IconHandStop size={40} /> Activate Gesture
            </Btn>
          )}
        </div>
      )}
    </header>
  );
}

// Bottom dock while gestures are on: camera view, then the gesture reference.
function GestureBar({ screen, g }) {
  const hints = HINTS[screen] ?? {};
  const range = screen === 'menu:cat' ? '1–5' : '1–4';
  return (
    <div className="dock">
      <CameraPreview g={g} />
      <div className="dock-hints">
        {GESTURE_ORDER.map((key) => {
          const [idle = '', focused] = hints[key] ?? [];
          const text = g.focus != null && focused ? focused : idle;
          const active = g.hold === key;
          const Icon = ICON[key];
          return (
            <div key={key} className={`hint ${active ? 'active' : ''} ${text ? '' : 'unused'}`}>
              <span className="hint-icon">
                {key === 'number' ? <b>{g.shownNumber ?? range}</b> : <Icon size={40} />}
                {active && <Ring progress={g.progress} size={76} stroke={6} />}
              </span>
              <span className="hint-name">{GESTURE_NAME[key]}</span>
              <span className="hint-does">{text || 'Not used here'}</span>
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
            ? 'No camera in this preview'
            : g.connected
              ? 'Starting camera…'
              : 'Connecting to camera…'}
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
        <IconCamera size={18} /> Not recorded
      </span>
      {!waiting && (
        <span className="cam-status">
          {g.hand ? (
            <>
              <IconCheck size={20} stroke={3} /> Hand seen
            </>
          ) : (
            'Hold your hand in the box'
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
  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => dispatch({ type: 'dismissToast', payload: { id: toast.id } }), 2600);
    return () => clearTimeout(t);
  }, [toast, dispatch]);
  if (!toast) return null;
  return (
    <div className="toast" role="status" key={toast.id}>
      {toast.text}
      {toast.source !== 'system' && <small>by {toast.source}</small>}
    </div>
  );
}

const TimeoutBanner = ({ seconds }) => (
  <div className="timeout" role="alert">
    <IconAlertTriangle size={56} />
    <div>
      <strong>No gesture seen. Camera turns off in {seconds} s</strong>
      Show any gesture to keep gestures on. Touch still works.
    </div>
  </div>
);

const BackBtn = ({ state, dispatch, children = 'Back' }) => (
  <Btn onClick={() => dispatch({ type: 'back' })}>
    <IconChevronLeft size={48} /> {children}
    <HoldTag show={state.gestureOn} gesture="thumbs_down" />
  </Btn>
);

/* ---------- screens ---------- */

function Welcome({ dispatch }) {
  return (
    <button type="button" className="screen welcome" onClick={() => dispatch({ type: 'start' })}>
      <FoodArt id="b2" className="welcome-food" label="Double Ayam Burger" />
      <h1>Order here</h1>
      <p className="lead">Use touch or hand gestures. Every step works both ways.</p>
      <span className="welcome-cta">Tap the screen to start</span>
      <p className="note">
        <IconCamera size={36} /> The camera stays off until you choose to use gestures.
      </p>
    </button>
  );
}

// Asked before the camera turns on (proposal 3.2 and 3.6)
function Consent({ dispatch }) {
  return (
    <section className="screen center">
      <span className="badge-icon">
        <IconHandStop size={140} stroke={1.6} />
      </span>
      <h1>Order with hand gestures?</h1>
      <p className="lead">
        Browse and choose food without touching the screen. You can switch between gestures and
        touch at any time.
      </p>
      <div className="privacy">
        <IconShieldLock size={56} />
        <p>
          If you say yes, the camera above this screen turns on and watches for your hand only. A
          small camera view at the bottom shows what it sees. The video is used to read your
          gestures in real time and is not kept.
        </p>
      </div>
      <div className="stack">
        <Btn
          kind="gesture xl"
          onClick={() => dispatch({ type: 'consent', payload: { accept: true } })}
        >
          <IconCamera size={52} /> Yes, use gestures
        </Btn>
        <Btn
          kind="secondary xl"
          onClick={() => dispatch({ type: 'consent', payload: { accept: false } })}
        >
          <IconHandFinger size={52} /> No, use touch only
        </Btn>
      </div>
    </section>
  );
}

// Shown on every activation and from the Gesture Reference button
function Guide({ state, dispatch }) {
  return (
    <section className="screen">
      <h1>How to use gestures</h1>
      <p className="lead">Hold your hand about an arm’s length from the screen.</p>
      <ul className="guide">
        {GUIDE.map(({ key, Icon, does, how }) => (
          <li key={key}>
            <span className="guide-icon">
              <Icon size={72} stroke={1.8} />
            </span>
            <span>
              <strong>{does}</strong>
              {how}
            </span>
          </li>
        ))}
      </ul>
      <Btn kind="primary xl" className="push" onClick={() => dispatch({ type: 'confirm' })}>
        {state.cart.length ? 'Back to my order' : 'Start ordering'}
        <HoldTag show={state.gestureOn} />
      </Btn>
    </section>
  );
}

function Menu({ state, dispatch }) {
  const sel = useContext(FocusCtx);
  const catMode = sel?.zone === 'cat';
  const items = ITEMS.filter((i) => i.cat === state.cat);
  const shown = items.slice(state.page * CONFIG.PER_PAGE, (state.page + 1) * CONFIG.PER_PAGE);
  const pages = pageCount(state.cat);
  const n = cartCount(state.cart);
  return (
    <section className={`menu ${catMode ? 'cat-mode' : ''}`}>
      <nav className="rail">
        <GestureTag Icon={IconHandGrab}>{catMode ? 'Pick 1–5' : 'Fist'}</GestureTag>
        {CATEGORIES.map((c, i) => (
          <Btn
            key={c.id}
            num={i + 1}
            zone="cat"
            kind={`cat ${c.id === state.cat ? 'current' : ''}`}
            onClick={() => dispatch({ type: 'setCat', payload: { cat: c.id } })}
          >
            <FoodArt id={c.icon} label={c.name} />
            {c.name}
          </Btn>
        ))}
      </nav>
      <div className="menu-main">
        <div className="menu-head">
          <h1>{CATEGORIES.find((c) => c.id === state.cat).name}</h1>
          <span>
            Page {state.page + 1} of {pages}
          </span>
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
              <FoodArt id={item.id} label={item.name} />
              <span className="card-name">{item.name}</span>
              <span className="price">{money(item.price)}</span>
            </Btn>
          ))}
        </div>
        <div className="pager">
          <Btn
            kind="round"
            aria-label="Previous page"
            disabled={state.page === 0}
            onClick={() => dispatch({ type: 'prevPage' })}
          >
            <IconChevronLeft size={56} />
          </Btn>
          <GestureTag Icon={IconHandStop}>Open palm for next page</GestureTag>
          <Btn
            kind="round"
            aria-label="Next page"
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
              {n} {n === 1 ? 'item' : 'items'}, <strong>{money(cartTotal(state.cart))}</strong>
            </>
          ) : (
            'Your order is empty'
          )}
        </span>
        <Btn kind="primary" disabled={!n} onClick={() => dispatch({ type: 'confirm' })}>
          Review order <HoldTag show={state.gestureOn && n > 0} />
        </Btn>
      </div>
    </section>
  );
}

function Item({ state, dispatch }) {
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
        <FoodArt id={item.id} label={item.name} />
      </div>
      <h1>{item.name}</h1>
      <p className="lead">{item.desc}</p>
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
              <span className="grow">
                {set ? 'Make it a set (fries and a drink)' : 'Ala carte'}
              </span>
              {set ? `+ ${money(CONFIG.SET_EXTRA)}` : ''}
            </Btn>
          ))}
        </div>
      )}
      <div className="qty">
        <strong>Quantity</strong>
        <Btn
          kind="round"
          num={nums.less}
          repeat
          aria-label={removing ? 'Remove from order' : 'One less'}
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
          aria-label="One more"
          disabled={d.qty >= 9}
          onClick={() => dispatch({ type: 'setQty', payload: { qty: d.qty + 1 } })}
        >
          <IconPlus size={56} />
        </Btn>
      </div>
      <div className="actions">
        <BackBtn state={state} dispatch={dispatch} />
        <Btn kind="primary grow" onClick={() => dispatch({ type: 'confirm' })}>
          {d.editId ? 'Update' : 'Add'} · {money(total)} <HoldTag show={state.gestureOn} />
        </Btn>
      </div>
    </section>
  );
}

function Review({ state, dispatch }) {
  const n = cartCount(state.cart);
  const pages = linePages(state.cart);
  const page = Math.min(state.linePage, pages - 1);
  const lines = state.cart.slice(page * CONFIG.LINES_PER_PAGE, (page + 1) * CONFIG.LINES_PER_PAGE);
  return (
    <section className="screen">
      <div className="menu-head">
        <h1>Your order</h1>
        {pages > 1 && (
          <span>
            Page {page + 1} of {pages}
          </span>
        )}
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
              <FoodArt id={item.id} label={item.name} />
              <span className="grow">
                <strong>
                  {l.qty} × {item.name}
                </strong>
                {isMain(item) && (
                  <small>{l.set ? 'Set with fries and a drink' : 'Ala carte'}</small>
                )}
                <b>{money(lineTotal(l))}</b>
              </span>
              <span className="change">
                <IconPencil size={36} /> Change
              </span>
            </Btn>
          );
        })}
        {!n && <p className="lead">Your order is empty.</p>}
      </div>
      {pages > 1 && (
        <div className="pager">
          <Btn
            kind="round"
            aria-label="Previous page"
            disabled={page === 0}
            onClick={() => dispatch({ type: 'prevPage' })}
          >
            <IconChevronLeft size={56} />
          </Btn>
          <GestureTag Icon={IconHandStop}>Open palm for next page</GestureTag>
          <Btn
            kind="round"
            aria-label="Next page"
            disabled={page >= pages - 1}
            onClick={() => dispatch({ type: 'nextPage' })}
          >
            <IconChevronRight size={56} />
          </Btn>
        </div>
      )}
      <div className="total">
        <span>
          Total · {n} {n === 1 ? 'item' : 'items'}
        </span>
        <strong>{money(cartTotal(state.cart))}</strong>
      </div>
      <div className="actions">
        <BackBtn state={state} dispatch={dispatch}>
          More food
        </BackBtn>
        <Btn kind="primary grow" disabled={!n} onClick={() => dispatch({ type: 'confirm' })}>
          Place order <HoldTag show={state.gestureOn} />
        </Btn>
      </div>
    </section>
  );
}

// Second step before paying. Survey respondents trusted gestures least for confirming a purchase.
function Confirm({ state, dispatch }) {
  return (
    <section className="screen center">
      <div className="panel">
        <span className="eyebrow">Step 2 of 2</span>
        <h1>Ready to pay?</h1>
        <p className="big-money">{money(cartTotal(state.cart))}</p>
        <p className="lead">You can still change your order.</p>
      </div>
      <div className="stack">
        <Btn kind="primary xl" onClick={() => dispatch({ type: 'confirm' })}>
          <IconCheck size={56} /> Yes, go to payment <HoldTag show={state.gestureOn} />
        </Btn>
        <Btn kind="secondary xl" onClick={() => dispatch({ type: 'back' })}>
          No, change my order <HoldTag show={state.gestureOn} gesture="thumbs_down" />
        </Btn>
      </div>
    </section>
  );
}

// Payment is simulated in the prototype
function Payment({ state, dispatch }) {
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
        <h1>
          {state.payMethod === 'card'
            ? 'Tap your card or phone on the reader below'
            : 'Sending your order…'}
        </h1>
        <p className="big-money">{money(cartTotal(state.cart))}</p>
      </section>
    );
  }
  return (
    <section className="screen center">
      <h1>How would you like to pay?</h1>
      <p className="big-money">{money(cartTotal(state.cart))}</p>
      <div className="pay-options">
        <Btn
          kind="pay"
          num={1}
          onClick={() => dispatch({ type: 'pay', payload: { method: 'card' } })}
        >
          <IconCreditCard size={120} stroke={1.5} />
          <strong>Card or e-wallet</strong>
          Pay here on the reader
        </Btn>
        <Btn
          kind="pay"
          num={2}
          onClick={() => dispatch({ type: 'pay', payload: { method: 'counter' } })}
        >
          <IconCash size={120} stroke={1.5} />
          <strong>Pay at counter</strong>
          Cash or card with staff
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
      <h1>Order placed</h1>
      <p className="lead">Your order number is</p>
      <p className="order-no">{state.orderNo}</p>
      <p className="lead">
        {state.payMethod === 'counter'
          ? 'Pay at the counter, then watch the screen above it for your number.'
          : 'Watch the screen above the counter. Your number lights up when your food is ready.'}
      </p>
      <Btn onClick={() => dispatch({ type: 'reset' })}>
        Finish · back to start in {Math.max(0, left)} s
      </Btn>
    </section>
  );
}

const SCREENS = {
  welcome: Welcome,
  consent: Consent,
  guide: Guide,
  menu: Menu,
  item: Item,
  review: Review,
  confirm: Confirm,
  payment: Payment,
  done: Done,
};