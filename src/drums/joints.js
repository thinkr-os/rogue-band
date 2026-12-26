/** Joint order of a tracker frame: kp[i*3] x, kp[i*3+1] y, kp[i*3+2] confidence. x mirrored, y down, both in picture heights. L/R are the player's own. */
export const JOINTS = ['nose', 'shoulderL', 'shoulderR', 'elbowL', 'elbowR', 'wristL', 'wristR', 'handL', 'handR', 'hipL', 'hipR', 'kneeL', 'kneeR', 'ankleL', 'ankleR', 'toeL', 'toeR'];
export const J = Object.fromEntries(JOINTS.map((n, i) => [n, i]));   // hand = the knuckles (index finger base), toe = the front of the foot
export const JOINT_COUNT = JOINTS.length;
