// The only Cocos component: resolution / safe area, platform lifecycle, touch routing,
// per-frame driving of the simulation, the world renderer (GameArt) and the UI (GameUI).
import {
  _decorator,
  Component,
  AudioClip,
  AudioSource,
  resources,
  Graphics,
  Color,
  input,
  Input,
  EventTouch,
  view,
  ResolutionPolicy,
  Layers,
  game,
  Game as EngineGame,
} from "cc";
import { Game } from "./core";
import { BoundedJoystick, InputSmoother } from "./joystick";
import { GameArt } from "./GameArt";
import { GameUI, type UIHost, type Layout } from "./GameUI";
import { Platform } from "./platform";
import { normalizeMeta, metaBonus, type MetaState } from "./meta";
import { joystickArea, normalizeLayout, DESIGN_WIDTH, DESIGN_HEIGHT } from "./ui-layout";
import { makeNode } from "./GameSprites";
const { ccclass } = _decorator;

@ccclass("BladeGame")
export class BladeGame extends Component {
  // `model`, `art`, `joystick` and `ui` are read by tests/cocos.spec.mjs.
  model!: Game;
  art!: GameArt;
  ui!: GameUI;
  joystick = new BoundedJoystick();
  private smoother = new InputSmoother();
  private metaState!: MetaState;
  private audio!: AudioSource;
  private clips: Partial<Record<"clash" | "break", AudioClip>> = {};
  private soundReadyAt = 0;
  private audioBlocked = false;
  private music!: AudioSource;
  private hidden = false;
  private touchId: number | null = null;
  private stick!: Graphics;
  private stickKey = "";
  private layoutKey = "";
  private layoutClock = 0;
  private screenLayout: Layout = { width: 420, height: 760, top: 0, bottom: 0 };
  private unsubscribe: (() => void)[] = [];

  onLoad() {
    Platform.init();
    this.metaState = normalizeMeta(Platform.load<unknown>("meta", null));
    this.model = new Game(Date.now(), metaBonus(this.metaState));
    this.audio = this.node.addComponent(AudioSource);
    for (const name of ["clash", "break"] as const)
      resources.load(`audio/${name}`, AudioClip, (error, clip) => {
        if (!error && this.isValid) this.clips[name] = clip;
      });
    // Background loop (tools/generate-bgm.py); follows settings, background and interruptions.
    this.music = this.node.addComponent(AudioSource);
    this.music.loop = true;
    this.music.volume = 0.35;
    this.music.playOnAwake = false;
    resources.load("audio/bgm", AudioClip, (error, clip) => {
      if (error || !this.isValid) return;
      this.music.clip = clip;
      this.syncMusic();
    });
    view.enableRetina(true);
    this.node.layer = Layers.Enum.UI_2D;
    this.art = new GameArt(this.node);
    this.stick = makeNode(this.node, "Joystick").addComponent(Graphics);
    this.ui = new GameUI(this.node, this.host());
    this.applyResolution();
    view.on("canvas-resize", this.applyResolution, this);
    input.on(Input.EventType.TOUCH_START, this.down, this);
    input.on(Input.EventType.TOUCH_MOVE, this.move, this);
    input.on(Input.EventType.TOUCH_END, this.up, this);
    input.on(Input.EventType.TOUCH_CANCEL, this.up, this);
    game.on(EngineGame.EVENT_HIDE, this.hide, this);
    game.on(EngineGame.EVENT_SHOW, this.show, this);
    this.unsubscribe.push(
      Platform.onHide(() => this.hide()),
      // Returning from background does not resume the battle: the UI shows its pause menu.
      Platform.onShow(() => this.show()),
      Platform.onAudioInterrupt(() => ((this.audioBlocked = true), this.syncMusic())),
      Platform.onAudioResume(() => ((this.audioBlocked = false), this.syncMusic())),
      Platform.onSettingsChange(() => this.syncMusic()),
    );
  }

  // ------------------------------------------------------------------ UIHost
  /** `model` stays a field (tests read it), so the UI gets a small adapter object. */
  private host(): UIHost {
    return {
      model: () => this.model,
      meta: () => this.metaState,
      saveMeta: () => Platform.save("meta", this.metaState),
      startRun: () => this.startRun(),
      goHome: () => this.goHome(),
    };
  }
  startRun() {
    this.stopInput();
    this.model = new Game(Date.now(), metaBonus(this.metaState));
    this.art.reset(this.model);
    Platform.track("run_start", { talents: Object.values(this.metaState.talents).reduce((a, b) => a + b, 0) });
  }
  goHome() {
    this.stopInput();
    if (this.model.phase === "playing" || this.model.phase === "upgrade") this.model.phase = "paused";
  }

  // ------------------------------------------------------------------ resolution
  /**
   * Fixed width 420: the visible height follows the screen aspect (≥ 760 on phones).
   * Screens wider than 420:760 (desktop, tablets) fall back to SHOW_ALL at 420 x 760.
   */
  private applyResolution() {
    const frame = view.getFrameSize();
    const tall = frame.width > 0 && frame.height / frame.width >= DESIGN_HEIGHT / DESIGN_WIDTH;
    view.setDesignResolutionSize(DESIGN_WIDTH, DESIGN_HEIGHT, tall ? ResolutionPolicy.FIXED_WIDTH : ResolutionPolicy.SHOW_ALL);
    const visible = view.getVisibleSize();
    const insets = Platform.safeInsets();
    const l = normalizeLayout({ height: Math.round(Math.max(DESIGN_HEIGHT, visible.height)), top: insets.top, bottom: insets.bottom });
    const key = `${l.height}|${l.top}|${l.bottom}`;
    if (key === this.layoutKey) return;
    this.layoutKey = key;
    this.screenLayout = l;
    this.art.setLayout(l);
    this.ui.layout(l);
    this.joystick.setArea(joystickArea(l));
    this.stickKey = "";
  }

  // ------------------------------------------------------------------ input
  private design(e: EventTouch) {
    const q = e.getUILocation();
    return { x: q.x, y: this.screenLayout.height - q.y, id: e.getID() ?? 0 };
  }
  private stopInput() {
    this.touchId = null;
    this.joystick.end();
    this.smoother.reset();
    if (this.model) this.model.input = { x: 0, y: 0 };
  }
  private hide() {
    this.stopInput();
    this.ui?.onHide();
    this.hidden = true;
    this.syncMusic();
  }
  private show() {
    this.hidden = false;
    this.audioBlocked = false;
    this.syncMusic();
  }
  private syncMusic() {
    const m = this.music;
    if (!m?.clip) return;
    const want = Platform.settings.music && !this.hidden && !this.audioBlocked;
    if (want && !m.playing) m.play();
    else if (!want && m.playing) m.pause();
  }
  private get battle() {
    return this.ui.screen === "battle" && this.model.phase === "playing";
  }
  private down(e: EventTouch) {
    const t = this.design(e);
    if (this.ui.touchStart(t.x, t.y, t.id)) return;
    if (!this.battle || this.touchId !== null || !this.joystick.begin(t.x, t.y)) return;
    this.touchId = t.id;
    this.joystick.move(t.x, t.y);
  }
  private move(e: EventTouch) {
    const t = this.design(e);
    if (this.ui.touchMove(t.x, t.y, t.id)) return;
    if (t.id === this.touchId && this.battle) this.joystick.move(t.x, t.y);
  }
  private up(e: EventTouch) {
    const t = this.design(e);
    if (t.id === this.touchId) {
      this.touchId = null;
      this.joystick.end();
    }
    this.ui.touchEnd(t.x, t.y, t.id);
  }

  // ------------------------------------------------------------------ frame
  update(dt: number) {
    if ((this.layoutClock += dt) > 0.5) {
      this.layoutClock = 0;
      this.applyResolution();
    }
    let g = this.model;
    // Card pop-up, pause, result, home: the stick's touch-end will not reach us, so drop it when
    // leaving battle. Entering battle must not: a touch that began in the same frame is a real one.
    if (!this.battle && (this.touchId !== null || this.joystick.active)) this.stopInput();
    if (this.battle) g.input = this.smoother.update(this.joystick.value, dt);
    g.tick(dt);
    g = this.model;
    const events = g.events.splice(0),
      sounds = g.sounds.splice(0);
    const cue = this.art.fx.handle(events, g, game.totalTime / 1000);
    if (sounds.includes("break")) cue.sound = "break";
    else if (sounds.length && !cue.sound) cue.sound = "clash";
    this.play(cue.sound);
    if (cue.vibrate) Platform.vibrate(cue.vibrate);
    this.art.minimapVisible = ["battle", "pause", "upgrade"].includes(this.ui.screen);
    this.art.sync(g, dt);
    this.ui.update(dt);
    this.drawStick();
  }
  private play(name: "clash" | "break" | null) {
    if (!name || this.audioBlocked || !Platform.settings.sound || this.model.phase !== "playing") return;
    const now = Date.now();
    if (now < this.soundReadyAt) return;
    const clip = this.clips[name];
    if (clip) this.audio.playOneShot(clip, name === "break" ? 0.65 : 0.45);
    this.soundReadyAt = now + 85;
  }
  /** Joystick ring + knob, only in battle; redrawn only when it changes. */
  private drawStick() {
    const j = this.joystick,
      on = this.battle;
    const key = on ? `${j.x.toFixed(1)},${j.y.toFixed(1)},${j.offsetX.toFixed(1)},${j.offsetY.toFixed(1)},${j.active}` : "off";
    if (key === this.stickKey) return;
    this.stickKey = key;
    const k = this.stick;
    k.clear();
    if (!on) return;
    const H = this.screenLayout.height;
    const x = j.x - 210,
      y = H / 2 - j.y;
    k.lineWidth = 1;
    k.fillColor = new Color(18, 44, 37, j.active ? 120 : 80);
    k.strokeColor = new Color(226, 205, 157, j.active ? 180 : 110);
    k.circle(x, y, j.radius + 1);
    k.fill();
    k.circle(x, y, j.radius + 1);
    k.stroke();
    if (j.active) {
      k.strokeColor = new Color(206, 232, 216, 45);
      k.moveTo(x, y);
      k.lineTo(x + j.offsetX, y - j.offsetY);
      k.stroke();
    }
    k.fillColor = new Color(210, 235, 219, j.active ? 140 : 90);
    k.circle(x + j.offsetX, y - j.offsetY, j.knobRadius);
    k.fill();
  }

  onDestroy() {
    for (const off of this.unsubscribe) off();
    view.off("canvas-resize", this.applyResolution, this);
    this.ui?.destroy();
    this.art?.destroy();
    input.off(Input.EventType.TOUCH_START, this.down, this);
    input.off(Input.EventType.TOUCH_MOVE, this.move, this);
    input.off(Input.EventType.TOUCH_END, this.up, this);
    input.off(Input.EventType.TOUCH_CANCEL, this.up, this);
    game.off(EngineGame.EVENT_HIDE, this.hide, this);
    game.off(EngineGame.EVENT_SHOW, this.show, this);
  }
}
