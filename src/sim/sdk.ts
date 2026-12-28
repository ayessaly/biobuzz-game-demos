/** The FTC SDK classes a program sees, tied to the simulated robot. Times and messages as in autosim/sdk and the SDK 12.0. */
import { Enum, format, List, makeEnum, raise, str, type Box, type Gen } from '../java/runtime';
import type { Arena } from './arena';
import { Motor, Servo360, type Mode } from './motor';
import type { Params } from './params';
import type { Robot } from './robot';

type Any = Record<string, any>; // eslint-disable-line
const Q = 'com.qualcomm.robotcore.', NAV = 'org.firstinspires.ftc.robotcore.external.navigation.', REV = 'com.qualcomm.hardware.rev.RevHubOrientationOnRobot';

/** The clock and the match, as the program feels them. */
export interface Host {
  /** Seconds since INIT. */
  readonly now: number;
  readonly started: boolean;
  readonly over: boolean;
  readonly arena: Arena;
  /** The program is busy for so long; the robot moves on. */
  spend(seconds: number): void;
  sleep(seconds: number): Gen<void>;
  waitForStart(): Gen<void>;
  /** The program ends itself. */
  quit(): never;
  /** New text on the Driver Hub. */
  show(text: string): void;
  readonly pads: [Any, Any];
}
export const LOOK = 2e-5, IDLE = 2e-4;
/** Servo for angles that the robot itself does not have: the spare one of Lesson 07. */
const SPARE = 'test_servo';
/** Everything a program can ask the hardware map for. */
export const DEVICES: [string, string][] = [
  ['left_drive', 'DcMotor'], ['right_drive', 'DcMotor'], ['intake', 'DcMotor'], ['launcher', 'DcMotor'], ['left_intake_servo', 'CRServo'], ['right_intake_servo', 'CRServo'], ['windmill', 'CRServo'], [SPARE, 'Servo'], ['imu', 'IMU'], ['Control Hub', 'VoltageSensor'],
];

const clip = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const same = (a: Any, name: string) => a?.$name === name;

export function sdk(host: Host): Record<string, Any> {
  // Asked by the compiler there is no robot yet; the classes are the same.
  const p: Params | undefined = host.arena?.robot.p, robot = host.arena?.robot as Robot, call = () => host.spend(p!.get('hub.callTime')), imuCall = () => host.spend(p!.get('hub.imuTime'));

  const Direction = makeEnum(`${Q}hardware.DcMotorSimple$Direction`, class extends Enum { inverted() { return same(this, 'FORWARD') ? Direction.REVERSE : Direction.FORWARD; } } as never);
  const RunMode = makeEnum(`${Q}hardware.DcMotor$RunMode`), Zero = makeEnum(`${Q}hardware.DcMotor$ZeroPowerBehavior`), ServoDirection = makeEnum(`${Q}hardware.Servo$Direction`);
  const toMode = (m: Any): Mode => (({ RUN_WITHOUT_ENCODERS: 'RUN_WITHOUT_ENCODER', RUN_USING_ENCODERS: 'RUN_USING_ENCODER', RESET_ENCODERS: 'STOP_AND_RESET_ENCODER' } as Record<string, Mode>)[m.$name] ?? m.$name);

  const AngleUnit = makeEnum(`${NAV}AngleUnit`, class extends Enum {
    private get deg() { return this.$name === 'DEGREES'; }
    toDegrees(a: number) { return this.deg ? a : (a * 180) / Math.PI; } toRadians(a: number) { return this.deg ? (a / 180) * Math.PI : a; }
    fromDegrees(a: number) { return this.deg ? a : (a / 180) * Math.PI; } fromRadians(a: number) { return this.deg ? (a * 180) / Math.PI : a; }
    fromUnit(u: Any, a: number) { return this.deg ? u.toDegrees(a) : u.toRadians(a); }
    normalize(a: number) { return this.deg ? turn(a, 360) : turn(a, 2 * Math.PI); }
    static normalizeDegrees(a: number) { return turn(a, 360); }
    static normalizeRadians(a: number) { return turn(a, 2 * Math.PI); }
  } as never);
  const MM: Record<string, number> = { METER: 1000, CM: 10, MM: 1, INCH: 25.4 };
  const DistanceUnit = makeEnum(`${NAV}DistanceUnit`, class extends Enum {
    private get mm() { return MM[this.$name]!; }
    toMm(v: number) { return v * this.mm; } toCm(v: number) { return (v * this.mm) / 10; } toMeters(v: number) { return (v * this.mm) / 1000; } toInches(v: number) { return (v * this.mm) / 25.4; }
    fromMm(v: number) { return v / this.mm; } fromCm(v: number) { return (v * 10) / this.mm; } fromMeters(v: number) { return (v * 1000) / this.mm; } fromInches(v: number) { return (v * 25.4) / this.mm; }
    fromUnit(u: Any, v: number) { return (v * MM[u.$name]!) / this.mm; }
  } as never);
  const CurrentUnit = makeEnum(`${NAV}CurrentUnit`, class extends Enum { toAmps(v: number) { return this.$name === 'AMPS' ? v : v / 1000; } toMilliAmps(v: number) { return this.$name === 'AMPS' ? v * 1000 : v; } convert(v: number, u: Any) { return this.$name === 'AMPS' ? u.toAmps(v) : u.toMilliAmps(v); } } as never);
  const Resolution = makeEnum(`${Q}util.ElapsedTime$Resolution`);

  class Pidf {
    $c = `${Q}hardware.PIDFCoefficients`; static $fields = ['p', 'i', 'd', 'f']; p = 0; i = 0; d = 0; f = 0;
    constructor(a?: number | Any, i = 0, d = 0, f = 0) { if (typeof a === 'object') { this.p = a.p; this.i = a.i; this.d = a.d; this.f = a.f ?? 0; } else { this.p = a ?? 0; this.i = i; this.d = d; this.f = f; } }
    text$() { return `PIDFCoefficients(p=${this.p.toFixed(6)} i=${this.i.toFixed(6)} d=${this.d.toFixed(6)} f=${this.f.toFixed(6)} alg=PIDF)`; }
  }
  class Pid { $c = `${Q}hardware.PIDCoefficients`; static $fields = ['p', 'i', 'd']; constructor(public p = 0, public i = 0, public d = 0) {} }

  class Device { getDeviceName() { return 'device'; } getConnectionInfo() { return 'Control Hub'; } }
  class MotorEx extends Device {
    $c = `${Q}hardware.DcMotorEx`;
    constructor(readonly m: Motor) { super(); }
    override getDeviceName() { return 'Motor'; }
    getPortNumber() { return this.m.port; }
    setDirection(d: Any) { this.m.reversed = same(d, 'REVERSE'); } getDirection() { return this.m.reversed ? Direction.REVERSE : Direction.FORWARD; }
    setPower(v: number) { v = clip(v, -1, 1); if (v !== this.m.power || this.m.bySpeed) call(); /* the SDK does not send the same power twice */ this.m.power = v; this.m.bySpeed = false; }
    getPower() { return this.m.power; }
    setZeroPowerBehavior(z: Any) { const f = same(z, 'FLOAT'); if (same(z, 'UNKNOWN')) raise('IllegalArgumentException', 'zeroPowerBehavior'); if (f !== this.m.float) call(); this.m.float = f; } getZeroPowerBehavior() { return this.m.float ? Zero.FLOAT : Zero.BRAKE; }
    setTargetPosition(v: number) { if (v !== this.m.target) call(); this.m.target = v; } getTargetPosition() { return this.m.target ?? 0; }
    isBusy() { call(); return this.m.busy; }
    getCurrentPosition() { call(); return this.m.position; }
    setMode(q: Any) {
      const m = toMode(q);
      if (m === this.m.mode && m !== 'STOP_AND_RESET_ENCODER') return;
      call();
      if (m === 'RUN_TO_POSITION' && this.m.target === null) raise('IllegalStateException', 'Failed to enable motor. You must set a target position before switching to RUN_TO_POSITION mode');
      this.m.setMode(m);
    }
    getMode() { return RunMode[this.m.mode]; }
    setMotorEnable() { call(); this.m.enabled = true; } setMotorDisable() { call(); this.m.enabled = false; } isMotorEnabled() { return this.m.enabled; }
    setVelocity(v: number, u?: Any) {
      if (u) v = u.toRadians(v) * this.m.ticksPerRadian;
      if (this.m.mode !== 'RUN_USING_ENCODER' && this.m.mode !== 'RUN_TO_POSITION') this.setMode(RunMode.RUN_USING_ENCODER);
      if (!this.m.bySpeed || v !== this.m.targetSpeed) call();
      this.m.bySpeed = true; this.m.targetSpeed = v;
    }
    getVelocity(u?: Any) { call(); return u ? u.fromRadians(this.m.rate / this.m.ticksPerRadian) : this.m.rate; }
    setPIDFCoefficients(q: Any, c: Any) {
      call();
      const m = toMode(q);
      if (m === 'RUN_USING_ENCODER') this.m.velocity = { p: c.p, i: c.i, d: c.d, f: c.f }; else if (m === 'RUN_TO_POSITION') this.m.positionP = c.p; else raise('IllegalArgumentException', `motor ${this.m.port}: mode ${m} is invalid as PID Mode`);
    }
    setVelocityPIDFCoefficients(p2: number, i: number, d: number, f: number) { this.setPIDFCoefficients(RunMode.RUN_USING_ENCODER, new Pidf(p2, i, d, f)); }
    setPositionPIDFCoefficients(v: number) { this.setPIDFCoefficients(RunMode.RUN_TO_POSITION, new Pidf(v)); }
    getPIDFCoefficients(q: Any) { call(); return toMode(q) === 'RUN_TO_POSITION' ? new Pidf(this.m.positionP) : new Pidf(this.m.velocity); }
    setTargetPositionTolerance(v: number) { this.m.tolerance = v; } getTargetPositionTolerance() { return this.m.tolerance; }
    getCurrent(u: Any) { call(); return u.convert(Math.abs(this.m.current), CurrentUnit.AMPS); }
  }
  class CrServo extends Device {
    $c = `${Q}hardware.CRServo`;
    constructor(readonly m: Servo360) { super(); }
    override getDeviceName() { return 'Continuous Rotation Servo'; }
    getPortNumber() { return this.m.port; }
    setDirection(d: Any) { this.m.reversed = same(d, 'REVERSE'); } getDirection() { return this.m.reversed ? Direction.REVERSE : Direction.FORWARD; }
    setPower(v: number) { v = clip(v, -1, 1); if (v !== this.m.power) call(); this.m.power = v; } getPower() { return this.m.power; }
  }
  /** The spare servo beside the robot: remembers its position, moves nothing in the picture. */
  class AngleServo extends Device {
    $c = `${Q}hardware.Servo`;
    private at = 0; private low = 0; private high = 1; private back = false;
    override getDeviceName() { return 'Servo'; }
    getPortNumber() { return 5; }
    setDirection(d: Any) { this.back = same(d, 'REVERSE'); } getDirection() { return this.back ? ServoDirection.REVERSE : ServoDirection.FORWARD; }
    setPosition(v: number) { v = clip(v, 0, 1); if (this.back) v = 1 - v; v = this.low + v * (this.high - this.low); if (v !== this.at) call(); this.at = v; }
    getPosition() { const v = (this.at - this.low) / (this.high - this.low); return clip(this.back ? 1 - v : v, 0, 1); }
    scaleRange(a: number, b: number) { if (!(a >= 0 && b <= 1 && a < b)) raise('IllegalArgumentException', 'min must be less than max'); this.low = a; this.high = b; }
  }
  class Voltage extends Device { $c = `${Q}hardware.VoltageSensor`; override getDeviceName() { return 'Control Hub'; } getVoltage() { call(); return robot.volts; } }

  // ---- heading sensor ----
  const Logo = makeEnum(`${REV}$LogoFacingDirection`), Usb = makeEnum(`${REV}$UsbFacingDirection`);
  class Mounting { $c = REV; constructor(readonly logo: Any, readonly usb: Any) { if (Math.floor(logo.$at / 2) === Math.floor(usb.$at / 2)) raise('IllegalArgumentException', 'The specified REV Hub orientation is physically impossible'); } }
  class ImuParameters { $c = `${Q}hardware.IMU$Parameters`; constructor(readonly mounting: Mounting) {} }
  class Angles {
    $c = `${NAV}YawPitchRollAngles`;
    constructor(private readonly unit: Any, private readonly y: number, private readonly pi: number, private readonly r: number, private readonly at: number) {}
    getYaw(u: Any = AngleUnit.DEGREES) { return u.fromUnit(this.unit, this.y); } getPitch(u: Any = AngleUnit.DEGREES) { return u.fromUnit(this.unit, this.pi); } getRoll(u: Any = AngleUnit.DEGREES) { return u.fromUnit(this.unit, this.r); } getAcquisitionTime() { return this.at; }
    text$() { return `{yaw=${this.y.toFixed(3)}, pitch=${this.pi.toFixed(3)}, roll=${this.r.toFixed(3)}}`; }
  }
  class Rates { $c = `${NAV}AngularVelocity`; static $fields = ['xRotationRate', 'yRotationRate', 'zRotationRate', 'acquisitionTime']; constructor(readonly u: Any, readonly xRotationRate: number, readonly yRotationRate: number, readonly zRotationRate: number, readonly acquisitionTime: number) {} }
  // Robot frame of the SDK: x right, y front, z up.
  const V: Record<string, number[]> = { UP: [0, 0, 1], DOWN: [0, 0, -1], FORWARD: [0, 1, 0], BACKWARD: [0, -1, 0], RIGHT: [1, 0, 0], LEFT: [-1, 0, 0] };
  /** Columns: hub axes (x to the I2C side, y to the USB side, z out of the logo) in the robot frame. */
  const axes = (o: Mounting) => { const z = V[o.logo.$name]!, y = V[o.usb.$name]!, x = [y[1]! * z[2]! - y[2]! * z[1]!, y[2]! * z[0]! - y[0]! * z[2]!, y[0]! * z[1]! - y[1]! * z[0]!]; return [0, 1, 2].map((i) => [x[i]!, y[i]!, z[i]!]); };
  const times = (a: number[][], b: number[][], turnB: boolean) => a.map((row) => [0, 1, 2].map((j) => row.reduce((s, v, k) => s + v * (turnB ? b[j]![k]! : b[k]![j]!), 0)));
  /** The hub stands on the outside of the right tower. If the program states another mounting, the heading comes out wrong here too. */
  const REAL = axes(new Mounting(Logo.RIGHT, Usb.UP));
  class HubImu extends Device {
    $c = `${Q}hardware.IMU`;
    private stated = axes(new Mounting(Logo.UP, Usb.FORWARD)); private zero = 0;
    override getDeviceName() { return 'IMU'; }
    /** Yaw, pitch, roll in radians as worked out from the stated mounting (order Z, X, Y). */
    private angles() {
      const a = (robot.yaw - robot.startYaw) * (1 + p!.get('hub.imuScale')) + (p!.get('hub.imuDrift') * Math.PI * host.now) / 180, c = Math.cos(a), s = Math.sin(a);
      const r = times(times([[c, -s, 0], [s, c, 0], [0, 0, 1]], REAL, false), this.stated, true);
      return [Math.atan2(-r[0]![1]!, r[1]![1]!), Math.asin(clip(r[2]![1]!, -1, 1)), Math.atan2(-r[2]![0]!, r[2]![2]!)] as const;
    }
    initialize(q: ImuParameters) { host.spend(0.1); this.stated = axes(q.mounting); this.zero = 0; return true; }
    resetYaw() { imuCall(); this.zero = this.angles()[0]; }
    getRobotYawPitchRollAngles() { imuCall(); const a = this.angles(), d = 180 / Math.PI; return new Angles(AngleUnit.DEGREES, turn((a[0] - this.zero) * d, 360), a[1] * d, a[2] * d, Math.round(host.now * 1e9)); }
    getRobotAngularVelocity(u: Any) { imuCall(); const v = [0, 1, 2].map((i) => u.fromRadians([0, 1, 2].reduce((s, k) => s + this.stated[i]![k]! * REAL[2]![k]! * robot.turnRate, 0))); return new Rates(u, v[0]!, v[1]!, v[2]!, Math.round(host.now * 1e9)); }
  }

  // ---- hardware map ----
  const devices = new Map<string, Any>();
  if (robot) {
    for (const m of [robot.left, robot.right, robot.intake, robot.launcher]) devices.set(m.name, new MotorEx(m));
    for (const m of [robot.leftCorner, robot.rightCorner, robot.windmill]) devices.set(m.name, new CrServo(m));
    devices.set(SPARE, new AngleServo()); devices.set('imu', new HubImu()); devices.set('Control Hub', new Voltage());
  }
  const KIND: Record<string, string[]> = { DcMotorEx: ['DcMotorEx', 'DcMotor', 'DcMotorSimple', 'HardwareDevice'], CRServo: ['CRServo', 'DcMotorSimple', 'HardwareDevice'], Servo: ['Servo', 'HardwareDevice'], IMU: ['IMU', 'HardwareDevice'], VoltageSensor: ['VoltageSensor', 'HardwareDevice'] };
  const short = (bin: string) => bin.slice(bin.lastIndexOf('.') + 1), fits = (d: Any, type: string) => KIND[short(d.$c)]!.includes(type);
  const find = (type: string, name: string | null) => { if (name === null) raise('NullPointerException', 'the device name is null'); const d = devices.get(name!.trim()); return d && fits(d, type) ? d : null; };
  const get = (type: string, name: string) => find(type, name) ?? raise('IllegalArgumentException', `Unable to find a hardware device with name "${name}" and type ${type}`);
  const listOf = (type: string) => { const l = new List(); l.all.push(...[...devices.values()].filter((d) => fits(d, type))); return l; };
  class Mapping { $c = `${Q}hardware.HardwareMap$DeviceMapping`; constructor(private readonly type: string) {} get(name: string) { return get(this.type, name); } contains(name: string) { return !!find(this.type, name); } size() { return this.all.length; } get all() { return listOf(this.type).all; } }
  class HardwareMap {
    $c = `${Q}hardware.HardwareMap`; static $fields = ['dcMotor', 'crservo', 'servo', 'voltageSensor'];
    dcMotor = new Mapping('DcMotor'); crservo = new Mapping('CRServo'); servo = new Mapping('Servo'); voltageSensor = new Mapping('VoltageSensor');
    get(type: Any | string, name?: string) { return typeof type === 'string' ? get('HardwareDevice', type) : get(short(type.bin), name!); }
    tryGet(type: Any, name: string) { return find(short(type.bin), name); }
    getAll(type: Any) { return listOf(short(type.bin)); }
    get all() { return [...devices.values()]; }
  }

  // ---- Driver Hub text ----
  class Item { $c = 'org.firstinspires.ftc.robotcore.external.Telemetry$Item'; retained = false; constructor(readonly screen: Screen, public caption: string, public value: string) {} setValue(a: unknown, b?: unknown[]) { this.value = b ? format(a as string, b) : str(a); return this; } setCaption(c: string) { this.caption = c; return this; } getCaption() { return this.caption; } setRetained(v: Box | null) { this.retained = !!v?.v; return this; } isRetained() { return this.retained; } addData(c: string, a: unknown, b?: unknown[]) { return this.screen.addData(c, a, b); } get line() { return `${this.caption} : ${this.value}`; } }
  class Line { $c = 'org.firstinspires.ftc.robotcore.external.Telemetry$Line'; retained = false; readonly items: Item[] = []; constructor(readonly screen: Screen, readonly head: string) {} addData(c: string, a: unknown, b?: unknown[]) { const i = new Item(this.screen, c, b ? format(a as string, b) : str(a)); this.items.push(i); return i; } get line() { return this.head + this.items.map((i) => i.line).join(' | '); } }
  class Screen {
    $c = 'org.firstinspires.ftc.robotcore.external.Telemetry';
    private rows: (Item | Line)[] = []; private sent = -1; private clears = true; private stale = false; private every = 0.25;
    /** Old rows go when the first new one comes, not at update(): an update without new data shows the same text again. */
    private fresh() { if (this.stale) { this.stale = false; this.rows = this.rows.filter((r) => r.retained); } }
    addData(c: string, a: unknown, b?: unknown[]) { const i = new Item(this, str(c), b ? format(a as string, b) : a === null ? raise('NullPointerException', 'telemetry value is null') : str(a)); this.fresh(); this.rows.push(i); return i; }
    addLine(s = '') { const l = new Line(this, str(s)); this.fresh(); this.rows.push(l); return l; }
    removeItem(i: Item) { const n = this.rows.length; this.rows = this.rows.filter((r) => r !== i); return this.rows.length < n; } removeLine(l: Line) { const n = this.rows.length; this.rows = this.rows.filter((r) => r !== l); return this.rows.length < n; }
    update() {
      const now = host.now, show = now - this.sent >= this.every || this.sent < 0;
      if (show) { this.sent = now; host.show(this.rows.map((r) => r.line).join('\n')); } // the real one also sends only four times a second
      this.stale = this.clears;
      return show;
    }
    clear() { this.stale = false; this.rows = this.rows.filter((r) => r.retained); } clearAll() { this.stale = false; this.rows = []; }
    isAutoClear() { return this.clears; } setAutoClear(on: boolean) { this.clears = on; } setMsTransmissionInterval(ms: number) { this.every = ms / 1000; } getMsTransmissionInterval() { return Math.round(this.every * 1000); }
    speak() {}
  }

  // ---- time ----
  class Timer {
    $c = `${Q}util.ElapsedTime`;
    private readonly ms: boolean; private zero: number;
    constructor(a?: Any | number) { this.ms = typeof a === 'object' && same(a, 'MILLISECONDS'); this.zero = typeof a === 'number' ? a / 1e9 : host.now; }
    /** Looking at the clock takes a moment, so a loop that only waits for time still ends. */
    seconds() { host.spend(LOOK); return host.now - this.zero; } milliseconds() { return this.seconds() * 1000; } nanoseconds() { return Math.trunc(this.seconds() * 1e9); }
    reset() { this.zero = host.now; } time() { return this.ms ? this.milliseconds() : this.seconds(); } startTime() { return this.ms ? this.zero * 1000 : this.zero; } startTimeNanoseconds() { return Math.trunc(this.zero * 1e9); }
    getResolution() { return this.ms ? Resolution.MILLISECONDS : Resolution.SECONDS; }
    text$() { return `${this.time().toFixed(4)} ${this.ms ? 'milliseconds' : 'seconds'}`; }
  }
  const tick = () => host.spend(LOOK);
  class OpMode {
    static $fields = ['hardwareMap', 'telemetry', 'gamepad1', 'gamepad2', 'time'];
    hardwareMap = new HardwareMap(); telemetry = new Screen(); gamepad1 = host.pads?.[0]; gamepad2 = host.pads?.[1]; time = 0; private zero = host.now;
    getRuntime() { tick(); return host.now - this.zero; } resetRuntime() { this.zero = host.now; } updateTelemetry(t: Screen) { t.update(); }
    requestOpModeStop() { host.quit(); } terminateOpModeNow() { host.quit(); }
    // Methods a program may leave out, but may also call with super.
    init_loop() {} start() {} stop() {}
    *init_loop$(): Gen<void> { /* nothing */ } *start$(): Gen<void> { /* nothing */ } *stop$(): Gen<void> { /* nothing */ }
  }
  class LinearOpMode extends OpMode {
    *waitForStart() { yield* host.waitForStart(); } *sleep(ms: number) { yield* host.sleep(ms / 1000); } idle() { host.spend(IDLE); }
    isStarted() { return host.started; } isStopRequested() { return host.over; }
    opModeIsActive() { const on = host.started && !host.over; if (on) host.spend(IDLE); return on; }
    opModeInInit() { const on = !host.started && !host.over; if (on) host.spend(IDLE); return on; }
  }
  const range = (min: number, max: number) => { if (min > max) raise('IllegalArgumentException', `min must be less than or equal to max`); };
  class Range { static clip = (v: number, a: number, b: number) => clip(v, a, b); static scale = (n: number, a: number, b: number, c: number, d: number) => { const m = (c - d) / (a - b), k = c - (a * (c - d)) / (a - b); return m * n + k; }; static throwIfRangeIsInvalid(v: number, a: number, b: number) { range(a, b); if (v < a || v > b) raise('IllegalArgumentException', `number ${v} is invalid; valid ranges are ${a}..${b}`); } }

  const hw = `${Q}hardware.`, tele = 'org.firstinspires.ftc.robotcore.external.Telemetry';
  return {
    [`${Q}eventloop.opmode.OpMode`]: OpMode, [`${Q}eventloop.opmode.OpModeInternal`]: OpMode, [`${Q}eventloop.opmode.LinearOpMode`]: LinearOpMode,
    [`${hw}HardwareDevice`]: Device, [`${hw}DcMotorEx`]: MotorEx, [`${hw}DcMotor`]: MotorEx, [`${hw}DcMotorSimple`]: CrServo, [`${hw}CRServo`]: CrServo, [`${hw}Servo`]: AngleServo, [`${hw}IMU`]: HubImu, [`${hw}VoltageSensor`]: Voltage,
    [`${hw}DcMotorSimple$Direction`]: Direction, [`${hw}DcMotor$RunMode`]: RunMode, [`${hw}DcMotor$ZeroPowerBehavior`]: Zero, [`${hw}Servo$Direction`]: ServoDirection, [`${hw}PIDFCoefficients`]: Pidf, [`${hw}PIDCoefficients`]: Pid,
    [`${hw}HardwareMap`]: HardwareMap, [`${hw}HardwareMap$DeviceMapping`]: Mapping, [`${hw}IMU$Parameters`]: ImuParameters, [REV]: Mounting, [`${REV}$LogoFacingDirection`]: Logo, [`${REV}$UsbFacingDirection`]: Usb, [`${hw}Gamepad`]: Pad,
    [`${NAV}AngleUnit`]: AngleUnit, [`${NAV}DistanceUnit`]: DistanceUnit, [`${NAV}CurrentUnit`]: CurrentUnit, [`${NAV}YawPitchRollAngles`]: Angles, [`${NAV}AngularVelocity`]: Rates,
    [`${Q}util.ElapsedTime`]: Timer, [`${Q}util.ElapsedTime$Resolution`]: Resolution, [`${Q}util.Range`]: Range, [tele]: Screen, [`${tele}$Item`]: Item, [`${tele}$Line`]: Line,
    'java.lang.System': { nanoTime: () => { tick(); return Math.round(host.now * 1e9); }, currentTimeMillis: () => { tick(); return Math.round(1.8e12 + host.now * 1000); } },
    'java.lang.Thread': class { $c = 'java.lang.Thread'; static *sleep(ms: number) { yield* host.sleep(ms / 1000); } static currentThread() { return new this(); } static yield() { tick(); } isInterrupted() { return host.over; } interrupt() {} },
    'java.util.concurrent.TimeUnit': makeEnum('java.util.concurrent.TimeUnit'),
  };
}
const turn = (a: number, full: number) => { while (a >= full / 2) a -= full; while (a < -full / 2) a += full; return a; };

export const BUTTONS = ['dpad_up', 'dpad_down', 'dpad_left', 'dpad_right', 'a', 'b', 'x', 'y', 'guide', 'start', 'back', 'left_bumper', 'right_bumper', 'left_stick_button', 'right_stick_button', 'touchpad'] as const;
export type Button = (typeof BUTTONS)[number];
const ALIAS: Record<string, Button> = { cross: 'a', circle: 'b', square: 'x', triangle: 'y', share: 'back', options: 'start', ps: 'guide' };
export interface PadInput { left_stick_x: number; left_stick_y: number; right_stick_x: number; right_stick_y: number; left_trigger: number; right_trigger: number; buttons: ReadonlySet<Button> }
export const REST: PadInput = { left_stick_x: 0, left_stick_y: 0, right_stick_x: 0, right_stick_y: 0, left_trigger: 0, right_trigger: 0, buttons: new Set() };

/** The SDK's Gamepad, filled from the real one. */
export class Pad {
  [k: string]: unknown;
  $c = `${Q}hardware.Gamepad`;
  static $fields = 'all';
  left_stick_x = 0; left_stick_y = 0; right_stick_x = 0; right_stick_y = 0; left_trigger = 0; right_trigger = 0; touchpad_finger_1 = false; touchpad_finger_2 = false; touchpad_finger_1_x = 0; touchpad_finger_1_y = 0; touchpad_finger_2_x = 0; touchpad_finger_2_y = 0; id = -1; timestamp = 0;
  left_trigger_pressed = false; right_trigger_pressed = false;
  constructor() { for (const b of BUTTONS) this[b] = false; for (const a of Object.keys(ALIAS)) this[a] = false; for (const b of [...BUTTONS, ...Object.keys(ALIAS), 'left_trigger', 'right_trigger']) this[`was_${b}`] = [false, false]; }
  feed(i: PadInput) {
    for (const k of ['left_stick_x', 'left_stick_y', 'right_stick_x', 'right_stick_y', 'left_trigger', 'right_trigger'] as const) this[k] = Math.fround(i[k]);
    const set = (name: string, field: string, on: boolean) => { if (on !== this[field]) (this[`was_${name}`] as boolean[])[on ? 0 : 1] = true; this[field] = on; };
    for (const b of BUTTONS) set(b, b, i.buttons.has(b));
    for (const [a, b] of Object.entries(ALIAS)) set(a, a, i.buttons.has(b));
    set('left_trigger', 'left_trigger_pressed', i.left_trigger > 0.5); set('right_trigger', 'right_trigger_pressed', i.right_trigger > 0.5);
  }
  atRest() { return !this.left_stick_x && !this.left_stick_y && !this.right_stick_x && !this.right_stick_y && !this.left_trigger && !this.right_trigger && BUTTONS.every((b) => !this[b]); }
  copy(o: Pad) { for (const [k, v] of Object.entries(o)) this[k] = Array.isArray(v) ? [...v] : v; }
  reset() { this.feed(REST); }
  resetEdgeDetection() { for (const k of Object.keys(this)) if (k.startsWith('was_')) this[k] = [false, false]; }
  rumble() {} rumbleBlips() {} stopRumble() {} setLedColor() {} isRumbling() { return false; } getGamepadId() { return this.id; }
}
// aWasPressed(), dpadUpWasReleased() …: true once per press
for (const b of [...BUTTONS, ...Object.keys(ALIAS), 'left_trigger', 'right_trigger']) {
  const camel = b.replace(/_(.)/g, (_, c: string) => c.toUpperCase());
  for (const [i, end] of [[0, 'WasPressed'], [1, 'WasReleased']] as const) (Pad.prototype as Record<string, unknown>)[camel + end] = function (this: Pad) { const w = this[`was_${b}`] as boolean[], v = w[i]!; w[i] = false; return v; };
}
