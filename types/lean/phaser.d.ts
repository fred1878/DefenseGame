/**
 * Phaser typings for the lean install.
 *
 * `npm run setup -- --with-tsc-biome` installs the vendored Phaser UMD bundle
 * as a stub package with no `types/`, so on a clean checkout every
 * `import Phaser from "phaser"` is an untyped module: `tsc` reported ~1,000
 * TS7016/TS2503/TS2339 errors that said nothing about the change being made.
 * This file stands in for the package declarations on that tree only.
 *
 * It is deliberately shallow. Phaser objects accept any member (index
 * signature) and the common chainable setters keep their type, but nothing
 * here validates what the game passes to Phaser. A lean typecheck therefore
 * checks this repository's own code — signatures, unused locals, override
 * modifiers, exact optional properties — while CI installs the real package
 * and checks the Phaser calls too (`tsconfig.json`).
 *
 * A few names are interfaces rather than `any` aliases, and it matters:
 * narrowing `any` with a type predicate whose target is also `any` gives
 * `never` (the touch-button `bg is Image` guards), and an intersection with
 * `any` (`UiRoundedRect = Graphics & {...}`) does not satisfy a generic
 * constraint. Those shapes need a real type to work, so `Image`, `Graphics`,
 * `Container`, `GameObject`, `Components.Visible` and `Scene` are typed while
 * everything else here stays open.
 *
 * Included by `tsconfig.lean.json` only. Never add it to `tsconfig.json`: on a
 * full install it would shadow the real, checked typings.
 */
declare namespace Phaser {
  /** Anything Phaser hands back: any member, plus the chainable setters. */
  interface AnyMember {
    [key: string]: any;
    destroy(fromScene?: boolean): void;
    x: number;
    y: number;
    active: boolean;
    visible: boolean;
    depth: number;
    alpha: number;
    angle: number;
    scaleX: number;
    scaleY: number;
    width: number;
    height: number;
    scene: any;
    registry: any;
    body: any;
    list: any[];
    add(child: any): any;
    remove(child: any, destroy?: boolean): any;
    setActive(value: boolean): this;
    setAlpha(topLeft?: number, topRight?: number, bottomLeft?: number, bottomRight?: number): this;
    setAngle(degrees?: number): this;
    setBlendMode(mode: any): this;
    setColor(color?: string): this;
    setCrop(x?: any, y?: any, width?: any, height?: any): this;
    setData(key: any, value?: any): this;
    setDepth(depth: number): this;
    setDisplaySize(width: number, height: number): this;
    setFillStyle(color?: number, alpha?: number): this;
    setFlipX(value: boolean): this;
    setFlipY(value: boolean): this;
    setInteractive(
      hitArea?: any,
      callback?: (hitArea: any, x: number, y: number, gameObject: any) => any,
      dropZone?: boolean,
    ): this;
    setMask(mask?: any): this;
    setName(name: string): this;
    setOrigin(x?: number, y?: number): this;
    setPipeline(pipeline?: any): this;
    setPosition(x?: number, y?: number, z?: number, w?: number): this;
    setScale(x?: number, y?: number): this;
    setScrollFactor(x?: number, y?: number): this;
    setSize(width: number, height: number): this;
    setStrokeStyle(lineWidth?: number, color?: number, alpha?: number): this;
    setStyle(style?: any): this;
    setTexture(key?: string, frame?: any): this;
    setTint(color?: number): this;
    setVisible(value: boolean): this;
    on(event: any, fn?: any, context?: any): this;
    once(event: any, fn?: any, context?: any): this;
    off(event: any, fn?: any, context?: any, once?: boolean): this;
    emit(event: any, ...args: any[]): boolean;
    getWorldTransformMatrix(tempMatrix?: any, parentMatrix?: any): any;
  }

  /**
   * Base class for scene classes. The named members are the ones the game
   * passes to its own structural types (`RegistryScene` and friends); a bare
   * index signature would not satisfy those. Lifecycle methods keep
   * `override` legal in subclasses.
   */
  class Scene {
    [key: string]: any;
    constructor(config?: any);
    registry: any;
    scale: any;
    scene: any;
    add: GameObjects.GameObjectFactory;
    make: any;
    children: ChildrenList;
    time: any;
    tweens: TweenManager;
    cameras: any;
    input: any;
    events: any;
    sys: any;
    load: any;
    textures: TextureManager;
    anims: any;
    sound: any;
    data: any;
    game: Game;
    physics: any;
    update(time: number, delta: number): void;
    destroy(fromScene?: boolean): void;
  }

  interface SceneManager {
    [key: string]: any;
    scenes: Scene[];
    getScene(key: string): any;
    getScenes(active?: boolean, visible?: boolean): Scene[];
    isActive(key: string): boolean;
    isVisible(key: string): boolean;
    isSleeping(key: string): boolean;
    start(key: string, data?: any): this;
    stop(key: string, data?: any): this;
    run(key: string, data?: any): this;
  }

  interface Game {
    [key: string]: any;
    scene: SceneManager;
    textures: TextureManager;
    loop: any;
    headlessStep(time: number, delta: number): void;
    step(time: number, delta: number): void;
    destroy(removeCanvas?: boolean, noReturn?: boolean): void;
  }
  const Game: new (config?: any) => Game;

  /** `scene.textures`. */
  interface TextureManager {
    [key: string]: any;
    get(key: any): any;
    getTextureKeys(): string[];
    exists(key: string): boolean;
  }

  /** `scene.children`: a list the game filters and walks. */
  interface ChildrenList {
    [key: string]: any;
    list: AnyMember[];
    getChildren(): AnyMember[];
  }

  /** `scene.tweens`: callers pass a config object with callbacks. */
  interface TweenManager {
    [key: string]: any;
    add(config: any): any;
    addCounter(config: any): any;
    killTweensOf(target: any): this;
    pauseAll(): this;
    resumeAll(): this;
  }

  const AUTO: number;
  const CANVAS: number;
  const HEADLESS: number;

  /** Also a type: blend modes are passed around as `Phaser.BlendModes`. */
  enum BlendModes {
    NORMAL = 0,
    ADD = 1,
    MULTIPLY = 2,
    SCREEN = 3,
    OVERLAY = 4,
    DARKEN = 5,
    LIGHTEN = 6,
    COLOR_DODGE = 7,
    COLOR_BURN = 8,
    HARD_LIGHT = 9,
    SOFT_LIGHT = 10,
    DIFFERENCE = 11,
    EXCLUSION = 12,
    HUE = 13,
    SATURATION = 14,
    COLOR = 15,
    LUMINOSITY = 16,
    ERASE = 17,
    SOURCE_IN = 18,
  }

  enum TintModes {
    FILL = 0,
    MULTIPLY = 1,
  }

  type Text = any;
  const Text: any;

  namespace Animations {
    namespace Events {
      const ANIMATION_COMPLETE: string;
      const ANIMATION_STOP: string;
    }
  }

  namespace Cameras {
    namespace Scene2D {
      type Camera = any;
      const Camera: any;
    }
  }

  namespace Core {
    type Config = any;
    const Config: any;
    namespace Events {
      const READY: string;
    }
  }

  namespace Data {
    type DataManager = any;
    const DataManager: any;
  }

  namespace Display {
    type Color = any;
    const Color: any;
  }

  namespace Filters {
    type Mask = any;
    const Mask: any;
  }

  namespace GameObjects {
    /**
     * Base for game object classes. An interface plus a constructor value (not
     * a class) so a generic `T extends GameObject` accepts any game object
     * type, as it does with the real declarations.
     */
    interface GameObject extends AnyMember {}
    const GameObject: new (...args: any[]) => GameObject;

    /**
     * A real interface, not an `any` alias: `isImageBg` narrows with
     * `bg is Phaser.GameObjects.Image`, and narrowing `any` by a predicate
     * whose target is also `any` yields `never`.
     */
    interface Image extends AnyMember {}
    const Image: any;
    /**
     * Also a real interface, not `any`: the game composes it with an
     * intersection (`UiRoundedRect = Graphics & {...}`) and narrows with
     * `bg is UiRoundedRect`; a predicate whose target is `any` narrows the
     * negative branch to `never`.
     */
    interface Graphics extends AnyMember {}
    const Graphics: any;
    interface Container extends AnyMember {}
    const Container: any;

    type Arc = any;
    const Arc: any;
    type BitmapText = any;
    const BitmapText: any;
    type Ellipse = any;
    const Ellipse: any;
    type Layer = any;
    const Layer: any;
    type NineSlice = any;
    const NineSlice: any;
    type Rectangle = any;
    const Rectangle: any;
    type RenderTexture = any;
    const RenderTexture: any;
    type Sprite = any;
    const Sprite: any;
    type Text = any;
    const Text: any;

    /** The factory behind `scene.add`; typed so a build chain keeps its type. */
    interface GameObjectFactory {
      [key: string]: any;
      image(x?: number, y?: number, texture?: string, frame?: any): Image;
      arc(...args: any[]): AnyMember;
      container(x?: number, y?: number, children?: any): Container;
      ellipse(...args: any[]): AnyMember;
      graphics(...args: any[]): AnyMember;
      rectangle(...args: any[]): AnyMember;
      sprite(...args: any[]): AnyMember;
      text(...args: any[]): AnyMember;
    }
    const GameObjectFactory: new (...args: any[]) => GameObjectFactory;

    namespace Components {
      type Alpha = any;
      type AlphaSingle = any;
      type Depth = any;
      type DisplaySize = any;
      type GetBounds = any;
      type ScrollFactor = any;
      type Transform = any;
      type TransformMatrix = any;
      const TransformMatrix: any;
      interface Visible extends AnyMember {}
    }
  }

  namespace Geom {
    type Rectangle = any;
    const Rectangle: any;
    type Circle = any;
    const Circle: any;
  }

  namespace Input {
    type InputPlugin = any;
    const InputPlugin: any;
    type Pointer = any;
    const Pointer: any;
  }

  namespace Loader {
    type LoaderPlugin = any;
    const LoaderPlugin: any;
    namespace Events {
      const COMPLETE: string;
      const FILE_LOAD_ERROR: string;
    }
  }

  namespace Math {
    type Vector2 = any;
    const Vector2: any;
    const Between: (min: number, max: number) => number;
    const Clamp: (value: number, min: number, max: number) => number;
    const DegToRad: (degrees: number) => number;
    const FloatBetween: (min: number, max: number) => number;
    const DEG_TO_RAD: number;
    const Distance: {
      Between: (x1: number, y1: number, x2: number, y2: number) => number;
    };
  }

  namespace Physics {
    namespace Arcade {
      type Body = any;
      const Body: any;
      type Collider = any;
      const Collider: any;
      type Group = any;
      const Group: any;
      type Image = any;
      const Image: any;
      type Sprite = any;
      const Sprite: any;
      type StaticBody = any;
      const StaticBody: any;
      type StaticGroup = any;
      const StaticGroup: any;
      namespace Events {
        const WORLD_STEP: string;
      }
    }
  }

  namespace Scale {
    type ScaleManager = any;
    const ScaleManager: any;
    const NONE: number;
    const WIDTH_CONTROLS_HEIGHT: number;
    const HEIGHT_CONTROLS_WIDTH: number;
    const FIT: number;
    const ENVELOP: number;
    const RESIZE: number;
    const CENTER: number;
    const CENTER_BOTH: number;
  }

  namespace Scenes {
    namespace Events {
      const CREATE: string;
      const DESTROY: string;
      const SHUTDOWN: string;
      const TRANSITION_COMPLETE: string;
      const TRANSITION_START: string;
    }
  }

  namespace Textures {
    /** Also a type: filter modes are passed around as `FilterMode`. */
    enum FilterMode {
      NEAREST = 0,
      LINEAR = 1,
    }

    type CanvasTexture = any;
    const CanvasTexture: any;
  }

  namespace Time {
    type TimerEvent = any;
    const TimerEvent: any;
  }

  namespace Tweens {
    type Tween = any;
    const Tween: any;
  }

  namespace Types {
    namespace Core {
      type GameConfig = any;
    }
    namespace GameObjects {
      namespace Text {
        type TextStyle = any;
      }
    }
    namespace Input {
      type EventData = any;
    }
  }
}

declare module "phaser" {
  export = Phaser;
}
