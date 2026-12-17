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
  IconHandClick,
  IconHandStop,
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

// A raised fist seen from the front, like the ✊ emoji: four folded fingers on top, the thumb
// across them, the wrist and cuff below. Drawn in the same line style as the Tabler icons, which
// have no fist (their "hand grab" is an open, grabbing hand).
// The drawing is narrower than the thumbs, so the view is zoomed in 1.15x around its centre
// (12.5, 13.25) to make it look the same size, with the line thinned by the same amount.
const FIST_ZOOM = 1.15;
function IconFist({ size = 24, stroke = 2 }) {
  const side = 24 / FIST_ZOOM;
  return (
    <svg
      width={size}
      height={size}
      viewBox={`${12.5 - side / 2} ${13.25 - side / 2} ${side} ${side}`}
      fill="none"
      stroke="currentColor"
      strokeWidth={stroke / FIST_ZOOM}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M6.5 11.5v-3a1.5 1.5 0 0 1 3 0" />
      <path d="M9.5 8.5v-1.5a1.5 1.5 0 0 1 3 0v1" />
      <path d="M12.5 8v-.5a1.5 1.5 0 0 1 3 0v1" />
      <path d="M15.5 8.5a1.5 1.5 0 0 1 3 0v4.5a5.5 5.5 0 0 1 -3 4.9v3.1" />
      <path d="M6.5 11.5v1.5a5.5 5.5 0 0 0 2.5 4.6v3.4" />
      <path d="M9.5 8.5v2M12.5 8v2.5M15.5 8.5v2" />
      <path d="M6.5 11.5h7.5a1.5 1.5 0 0 1 0 3h-4.5" />
      <path d="M9 21h6.5" />
    </svg>
  );
}

// The open palm sign. Tabler's raised hand is taller than the thumbs, so it is drawn at 90% inside a
// box of the full size (the line kept as thick as the others).
const PALM_SCALE = 0.9;
function IconPalm({ size = 24, stroke = 2 }) {
  return (
    <span className="palm-icon" style={{ width: size, height: size }}>
      <IconHandStop size={size * PALM_SCALE} stroke={stroke / PALM_SCALE} />
    </span>
  );
}

// Gestures in the order the guide and the bottom bar list them.
// Their action text lives in i18n.js as guide_<key>. Numbers have no hand picture: they show 1–4.
const GUIDE = [
  { key: 'number', Icon: null },
  { key: 'thumbs_up', Icon: IconThumbUp },
  { key: 'thumbs_down', Icon: IconThumbDown },
  { key: 'fist', Icon: IconFist },
  { key: 'open_palm', Icon: IconPalm },
];
const ICON = Object.fromEntries(GUIDE.map((g) => [g.key, g.Icon]));

// Bottom bar: all five gestures in the GUIDE order, with what each one does on the current screen.
// [text key, text key while a box is highlighted]. No text: the gesture does nothing there (faded).
// Numbers press their box straight away, so only the cancel box and payment ever have a highlight.
const HINTS = {
  guide: { thumbs_up: ['startOrdering'], thumbs_down: ['close'] },
  'guide:setup': { thumbs_up: ['next'], thumbs_down: ['back'] }, // the first guide, before the language
  menu: {
    number: ['pickFood'],
    thumbs_up: ['reviewOrder'],
    thumbs_down: ['cancelOrder'],
    fist: ['categories'],
    open_palm: ['nextPage'],
  },
  'menu:cat': {
    number: ['pickCategory'],
    thumbs_up: ['reviewOrder'],
    thumbs_down: ['backToFood'],
    fist: ['backToFood'],
    open_palm: ['pick5'],
  },
  item: { number: ['pickOption'], thumbs_up: ['addToOrder'], thumbs_down: ['back'] },
  review: {
    number: ['pickLine'],
    thumbs_up: ['placeOrder'],
    thumbs_down: ['moreFood'],
    open_palm: ['nextPage'],
  },
  confirm: { thumbs_up: ['goToPayment'], thumbs_down: ['changeOrder'] },
  language: { number: ['pickLanguage'], thumbs_down: ['back'] },
  // the "Cancel this order?" box: the box is the check, so 1 cancels and 2 keeps ordering straight away
  cancel: { number: ['pick1or2'], thumbs_down: ['keepOrdering'] },
  payment: { number: ['pick1or2'], thumbs_down: ['back'] },
};

// { lang, t }: the chosen language and its text lookup, shared with every component.
const LangCtx = createContext({ lang: 'en', t: makeT('en') });
const useLang = () => useContext(LangCtx);

// The text lookups for all three languages, for the screens shown before a language is chosen.
const ALL_T = LANGS.map((l) => makeT(l.id));
// One line in all three: English as the main line, Bahasa Melayu and Chinese smaller below it
// (side by side, or one under the other with `lines` for longer text).
function Tri({ k, main: Main = 'strong', className = '', lines = false }) {
  const [en, ...rest] = ALL_T.map((t) => t(k));
  return (
    <span className={`tri ${className}`}>
      <Main className="tri-main">{en}</Main>
      {lines ? (
        rest.map((text) => (
          <span key={text} className="tri-other">
            {text}
          </span>
        ))
      ) : (
        <span className="tri-other">{rest.join('  •  ')}</span>
      )}
    </span>
  );
}

// { zone }: which numbered boxes the number signs point at ("main", or "cat" after a fist).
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
      : state.setup && state.screen === 'guide'
        ? 'guide:setup'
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
            <FocusCtx.Provider value={state.gestureOn ? { zone: g.zone } : null}>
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

// The 1080 x 1920 kiosk screen scaled to the largest size that fits the window with a margin
// all round, so it shows as a device screen (dark bezel) in the middle of the window.
const MARGIN = 40; // px on each side: bezel (App.css .frame) plus space around it
function useFitScale() {
  const fit = () =>
    Math.min((window.innerWidth - 2 * MARGIN) / W, (window.innerHeight - 2 * MARGIN) / H);
  const [scale, setScale] = useState(fit);
  useEffect(() => {
    const onResize = () => setScale(fit());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return scale;
}

/* ---------- shared pieces ---------- */

// num: the number shown in the top-left corner; that number sign presses this box.
// zone: numbers only work in the active zone ("main", or "cat" after a fist).
// repeat: holding the number keeps pressing it (+ and −).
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
  return (
    <button
      type="button"
      className={`btn ${kind} ${className}`}
      data-num={num}
      data-zone={num != null ? zone : undefined}
      data-repeat={repeat ? '' : undefined}
      {...rest}
    >
      {live && <span className="num">{num}</span>}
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
  const ordering =
    !state.setup && !['welcome', 'language', 'consent', 'done'].includes(state.screen);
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
  const range = screen === 'menu:cat' ? '1–5' : screen === 'language' ? '1–3' : '1–4';
  return (
    <div className="dock">
      <CameraPreview g={g} />
      <div className="dock-hints">
        {GUIDE.map(({ key, Icon }) => {
          const [textKey = ''] = hints[key] ?? [];
          const text = textKey ? t(textKey) : '';
          const active = g.hold === key;
          return (
            <div key={key} className={`hint ${active ? 'active' : ''} ${text ? '' : 'unused'}`}>
              <span className="hint-icon">
                {key === 'number' ? <b>{g.shownNumber ?? range}</b> : <Icon size={50} />}
                {active && <Ring progress={g.progress} size={80} stroke={6} />}
              </span>
              <span className="hint-name">{t(`g_${key}`)}</span>
              {text && <span className="hint-does">{text}</span>}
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
  const unclear = g.hand && g.seenAs === 'unclear';
  // "n3" -> "3", "thumbs_up" -> "Thumbs up"
  const seenName = g.seenAs?.[0] === 'n' ? g.seenAs.slice(1) : g.seenAs && t(`g_${g.seenAs}`);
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
        <span className={`cam-status ${unclear ? 'unclear' : ''}`} aria-live="polite">
          {!g.hand ? (
            t('holdHandBox')
          ) : unclear ? (
            t('gestureUnclear')
          ) : (
            <>
              <IconCheck size={20} stroke={3} /> {seenName || t('handSeen')}
            </>
          )}
        </span>
      )}
    </div>
  );
}

// Hold progress drawn around a gesture circle. It fills the circle it sits in (100%), so it stays
// centred on the circle whatever size the CSS gives it; size only sets the drawing's scale.
function Ring({ progress, size, stroke = 7 }) {
  const rad = (size - stroke) / 2;
  const c = 2 * Math.PI * rad;
  return (
    <svg className="ring" width="100%" height="100%" viewBox={`0 0 ${size} ${size}`}>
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

// Previous / next page buttons, with the open palm reminder between them
function Pager({ page, pages, dispatch }) {
  const { t } = useLang();
  return (
    <div className="pager">
      <Btn
        kind="round"
        aria-label={t('previousPage')}
        disabled={page === 0}
        onClick={() => dispatch({ type: 'prevPage' })}
      >
        <IconChevronLeft size={56} />
      </Btn>
      <GestureTag Icon={IconPalm}>{t('palmNextPage')}</GestureTag>
      <Btn
        kind="round"
        aria-label={t('nextPage')}
        disabled={page >= pages - 1}
        onClick={() => dispatch({ type: 'nextPage' })}
      >
        <IconChevronRight size={56} />
      </Btn>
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

// Shown before a language is chosen, so every line appears in all three.
// Touch goes to the language; gestures ask about the camera first.
function Welcome({ dispatch }) {
  const [en, ms, zh] = ALL_T;
  return (
    <section className="screen welcome">
      <span className="welcome-art">
        <FoodArt id="b2" className="welcome-food" label="Double Ayam Burger" />
      </span>
      <h1>{en('welcome')}</h1>
      <p className="welcome-other">
        {ms('welcome')} • {zh('welcome')}
      </p>
      <div className="welcome-choices">
        <Btn kind="primary xl" onClick={() => dispatch({ type: 'start' })}>
          <IconHandClick size={60} /> {en('orderByTouch')}
        </Btn>
        <p className="welcome-other small">
          {ms('orderByTouch')} • {zh('orderByTouch')}
        </p>
        <Btn
          kind="gesture xl"
          onClick={() => dispatch({ type: 'start', payload: { gestures: true } })}
        >
          <IconHandStop size={60} /> {en('orderWithGestures')}
        </Btn>
        <p className="welcome-other small">
          {ms('orderWithGestures')} • {zh('orderWithGestures')}
        </p>
      </div>
      <p className="note">
        <span>
          <IconCamera size={30} className="inline-icon" /> {en('cameraStaysOff')}
          <br />
          {ms('cameraStaysOff')}
          <br />
          {zh('cameraStaysOff')}
        </span>
      </p>
    </section>
  );
}

// Malaysia's three main languages. The choice translates every screen after this one.
// With gestures on, showing 1, 2 or 3 picks a language straight away.
function Language({ state, dispatch }) {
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
      <BackBtn state={state} dispatch={dispatch}>
        {ALL_T.map((tt) => tt('back')).join('  •  ')}
      </BackBtn>
    </section>
  );
}

// Asked before the camera turns on (proposal 3.2 and 3.6): at the start in all three languages
// (short, as no language is chosen yet), or in the chosen language from "Use gestures" mid-order.
function Consent({ state, dispatch }) {
  const { t } = useLang();
  const yes = () => dispatch({ type: 'consent', payload: { accept: true } });
  const no = () => dispatch({ type: 'consent', payload: { accept: false } });
  if (state.setup) {
    return (
      <section className="screen center consent-tri">
        <span className="badge-icon">
          <IconHandStop size={140} stroke={1.6} />
        </span>
        <Tri k="cameraQuestion" main="h1" />
        <div className="privacy">
          <IconShieldLock size={56} />
          <Tri k="cameraShort" lines />
        </div>
        <div className="stack">
          <Btn kind="gesture xl" onClick={yes}>
            <IconCamera size={52} /> {ALL_T[0]('yesCamera')}
          </Btn>
          <p className="welcome-other small">
            {ALL_T[1]('yesCamera')} • {ALL_T[2]('yesCamera')}
          </p>
          <Btn kind="secondary xl" onClick={no}>
            <IconHandClick size={52} /> {ALL_T[0]('noUseTouch')}
          </Btn>
          <p className="welcome-other small">
            {ALL_T[1]('noUseTouch')} • {ALL_T[2]('noUseTouch')}
          </p>
        </div>
        <BackBtn state={state} dispatch={dispatch}>
          {ALL_T.map((tt) => tt('back')).join('  •  ')}
        </BackBtn>
      </section>
    );
  }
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
        <Btn kind="gesture xl" onClick={yes}>
          <IconCamera size={52} /> {t('yesGestures')}
        </Btn>
        <Btn kind="secondary xl" onClick={no}>
          <IconHandClick size={52} /> {t('noTouch')}
        </Btn>
      </div>
      <BackBtn state={state} dispatch={dispatch} />
    </section>
  );
}

// Shown on every activation and from the Gesture Reference button. The first time (before a
// language is chosen) it is in all three languages and leads on to the language choice.
function Guide({ state, dispatch }) {
  const { t } = useLang();
  const tri = state.setup;
  return (
    <section className={`screen guide-screen ${tri ? 'guide-tri' : ''}`}>
      {tri ? <Tri k="guideTitle" main="h1" /> : <h1>{t('guideTitle')}</h1>}
      {tri ? (
        <Tri k="guideLead" main="span" className="lead" lines />
      ) : (
        <p className="lead">{t('guideLead')}</p>
      )}
      <ul className="guide">
        {GUIDE.map(({ key, Icon }) => (
          <li key={key}>
            <span className="guide-icon" role="img" aria-label={t(`g_${key}`)}>
              {Icon ? <Icon size={80} stroke={1.8} /> : <b>1–4</b>}
              <small>{t(`g_${key}`)}</small>
            </span>
            {tri ? <Tri k={`guide_${key}`} /> : <strong>{t(`guide_${key}`)}</strong>}
            {key === 'number' && (
              <span className="guide-nums" aria-hidden="true">
                {[1, 2, 3, 4].map((n) => (
                  <b key={n}>{n}</b>
                ))}
              </span>
            )}
          </li>
        ))}
      </ul>
      {tri ? (
        <div className="actions">
          <BackBtn state={state} dispatch={dispatch} />
          <Btn
            kind="primary"
            className="grow guide-next"
            onClick={() => dispatch({ type: 'confirm' })}
          >
            {ALL_T.map((tt) => tt('next')).join(' • ')}
            <HoldTag show={state.gestureOn} />
          </Btn>
        </div>
      ) : (
        <Btn kind="primary xl" className="push" onClick={() => dispatch({ type: 'confirm' })}>
          {state.cart.length ? t('backToMyOrder') : t('startOrdering')}
          <HoldTag show={state.gestureOn} />
        </Btn>
      )}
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
        <GestureTag Icon={IconFist}>{catMode ? t('pickRange') : t('fistTag')}</GestureTag>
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
        <div className="grid" key={`${state.cat}${state.page}`}>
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
        <Pager page={state.page} pages={pages} dispatch={dispatch} />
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
          {d.editId ? t('update') : t('add')} · {money(lineTotal(d))}{' '}
          <HoldTag show={state.gestureOn} />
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
      {pages > 1 && <Pager page={page} pages={pages} dispatch={dispatch} />}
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
const PAY_METHODS = [
  { method: 'card', Icon: IconCreditCard, title: 'cardEwallet', note: 'payHere' },
  { method: 'counter', Icon: IconCash, title: 'payCounter', note: 'cashCard' },
];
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
        {PAY_METHODS.map(({ method, Icon, title, note }, i) => (
          <Btn
            key={method}
            kind="pay"
            num={i + 1}
            onClick={() => dispatch({ type: 'pay', payload: { method } })}
          >
            <Icon size={120} stroke={1.5} />
            <strong>{t(title)}</strong>
            {t(note)}
          </Btn>
        ))}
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
