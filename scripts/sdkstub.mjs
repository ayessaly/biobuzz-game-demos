// usage: node scripts/sdkstub.mjs folder-with-RobotCore/classes.jar-and-Hardware/classes.jar
// Writes src/java/sdk.txt: the public declarations of the FTC SDK classes the simulator knows, as javap prints them,
// and src/java/sdkNames.txt: the names of all other public SDK classes, so that a message can say "exists, but not here".
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const jars = process.argv[2], env = { ...process.env, JAVA_TOOL_OPTIONS: '', _JAVA_OPTIONS: '' };
const run = (cmd, args) => execFileSync(cmd, args, { env, encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] });
const all = ['RobotCore', 'Hardware'].map((n) => `${jars}/${n}/classes.jar`);
const Q = 'com.qualcomm.robotcore.', N = 'org.firstinspires.ftc.robotcore.external.';
const KNOWN = [
  ...['OpMode', 'OpModeInternal', 'LinearOpMode', 'Autonomous', 'TeleOp', 'Disabled'].map((n) => `${Q}eventloop.opmode.${n}`),
  ...['HardwareDevice', 'HardwareDevice$Manufacturer', 'DcMotor', 'DcMotor$RunMode', 'DcMotor$ZeroPowerBehavior', 'DcMotorEx', 'DcMotorSimple', 'DcMotorSimple$Direction', 'CRServo', 'Servo', 'Servo$Direction',
    'Gamepad', 'HardwareMap', 'HardwareMap$DeviceMapping', 'IMU', 'IMU$Parameters', 'ImuOrientationOnRobot', 'PIDFCoefficients', 'PIDCoefficients', 'VoltageSensor'].map((n) => `${Q}hardware.${n}`),
  ...['ElapsedTime', 'ElapsedTime$Resolution', 'Range'].map((n) => `${Q}util.${n}`),
  `${N}Telemetry`, `${N}Telemetry$Item`, `${N}Telemetry$Line`,
  ...['AngleUnit', 'AngularVelocity', 'CurrentUnit', 'DistanceUnit', 'YawPitchRollAngles'].map((n) => `${N}navigation.${n}`),
  'com.qualcomm.hardware.rev.RevImuOrientationOnRobot', 'com.qualcomm.hardware.rev.RevHubOrientationOnRobot', 'com.qualcomm.hardware.rev.RevHubOrientationOnRobot$LogoFacingDirection', 'com.qualcomm.hardware.rev.RevHubOrientationOnRobot$UsbFacingDirection',
];
const text = run('javap', ['-public', '-constants', '-cp', all.join(':'), ...KNOWN]);
const out = text.replace(/^(Compiled from|Picked up).*\n/gm, '').replace(/^\s*(public static )?\{\};\n/gm, '')
  .replace(/^(\s*)(public |final |abstract |static |volatile |default |strictfp )+/gm, (m, space) => { const keep = ['static', 'final', 'abstract', 'default'].filter((w) => m.includes(`${w} `)); return `${space ? ' ' : ''}${keep.map((w) => `${w} `).join('')}`; })
  .replace(/= (-?)([\d.E+-]+)([dfl]?);/g, '= $1$2$3;');
writeFileSync('src/java/sdk.txt', out);
const names = all.flatMap((j) => run('unzip', ['-Z1', j]).split('\n')).filter((f) => /^(com\/qualcomm|org\/firstinspires)\/.*\.class$/.test(f) && !/\$\d/.test(f) && !/\/internal\//.test(f)).map((f) => f.slice(0, -6).replaceAll('/', '.')).filter((n) => !n.includes('$') && !KNOWN.includes(n)).sort();
let last = '';
const rows = [];
for (const n of names) { const i = n.lastIndexOf('.'), p = n.slice(0, i); if (p !== last) { rows.push(p); last = p; } rows[rows.length - 1] += ` ${n.slice(i + 1)}`; }
writeFileSync('src/java/sdkNames.txt', rows.join('\n'));
console.log(out.length, names.length);
