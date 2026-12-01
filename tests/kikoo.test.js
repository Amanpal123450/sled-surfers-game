import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../src/core/game.js';
import { KikooSession } from '../src/utils/kikoo-session.js';
import { sendToKikoo } from '../src/utils/kikoo-bridge.js';

const noop = () => {};
function fixture() {
  const events = [];
  const node = () => ({ style: {}, classList: { remove: noop }, textContent: '' });
  const elements = new Map();
  globalThis.document = { getElementById: id => {
    if (!elements.has(id)) elements.set(id, node());
    return elements.get(id);
  } };
  const game = Object.assign(Object.create(Game.prototype), {
    state: 'ready', gameMode: 'sprint', courseSeed: 42,
    score: 0, distance: 0, coins: 0,
    kikoo: new KikooSession((event, data) => events.push({ event, data })),
    startScreen: node(), hud: node(), gameOverScreen: node(),
    sounds: { play: noop, stopAllSources: noop }, clock: { start: noop },
    _playBgMusic: noop, _stopBgMusic: noop, _clearSkyObjects: noop,
    _spawnConfetti: noop, _cleanupExplosion: noop,
  });
  return { game, events, elements };
}

test('real start emits once; 100m milestones catch up without duplicates', () => {
  const { game, events } = fixture();
  game.start(); game.start();
  assert.equal(events.length, 1);
  assert.equal(events[0].event, 'game_start');
  assert.equal(events[0].data.score, 0);
  game.distance = 99.9; game.kikoo.progress(game);
  assert.equal(events.length, 1);
  game.distance = 305.8; game.score = 30; game.coins = 3;
  game.kikoo.progress(game); game.kikoo.progress(game);
  assert.deepEqual(events.slice(1).map(e => e.data.milestone), [100, 200, 300]);
  assert.equal(events[1].data.score, 305);
  assert.equal(events[1].data.distance, 305);
  assert.equal(events[1].data.bonusScore, 30);
  assert.equal(events[1].data.coins, 3);
});

test('race callback waits for GO and duplicate GO is ignored', () => {
  const { game, events } = fixture();
  game.gameMode = 'jana_bunny';
  game._beginRaceCountdown = () => { game.state = 'countdown'; };
  game.start();
  assert.equal(events.length, 0);
  game._raceGo(); game._raceGo();
  assert.equal(events.length, 1);
  assert.equal(events[0].data.mode, 'jana_bunny');
});

test('continue keeps session and milestones; second death ends once', () => {
  const { game, events } = fixture();
  game.start(); game.distance = 120; game.kikoo.progress(game);
  game._showGameOverScreen();
  assert.equal(events.filter(e => e.event === 'game_over').length, 0);
  game._continuePlay();
  assert.equal(game.state, 'playing');
  assert.equal(game.distance, 130);
  game.kikoo.progress(game);
  game._showGameOverScreen(); game._showGameOverScreen();
  assert.equal(events.filter(e => e.event === 'game_start').length, 1);
  assert.equal(events.filter(e => e.event === 'milestone_reached').length, 1);
  assert.equal(events.filter(e => e.event === 'game_over').length, 1);
  assert.equal(events.at(-1).data.outcome, 'lost');
  assert.equal(events.at(-1).data.sessionId, events[0].data.sessionId);
});

test('continue timeout finalizes and cannot revive finished run', () => {
  const { game, events } = fixture();
  const original = globalThis.setInterval;
  let tick;
  globalThis.setInterval = callback => { tick = callback; return null; };
  try {
    game.start(); game._showGameOverScreen();
    for (let i = 0; i < 10; i++) tick();
    assert.equal(events.at(-1).event, 'game_over');
    game._continuePlay();
    assert.equal(game.state, 'gameover');
  } finally { globalThis.setInterval = original; }
});

test('win and direct game over are deduplicated; replay has a new session', () => {
  const { game, events } = fixture();
  game.start(); game.distance = 250; game._win(); game._win();
  assert.equal(events.at(-1).data.outcome, 'won');
  assert.equal(events.filter(e => e.event === 'game_over').length, 1);
  const previous = events[0].data.sessionId;
  game.state = 'ready'; game.distance = 0; game.start();
  assert.notEqual(events.at(-1).data.sessionId, previous);
  game.gameOver(); game.gameOver();
  assert.equal(events.filter(e => e.event === 'game_over').length, 2);
  assert.equal(events.at(-1).data.distance, 0);
});

test('main menu finalizes pending loss before resetting counters', () => {
  const { game, events } = fixture();
  game.start(); game.distance = 175; game._showGameOverScreen();
  game._returnToMainMenu();
  assert.equal(game.state, 'ready');
  assert.equal(events.at(-1).data.outcome, 'lost');
  assert.equal(events.at(-1).data.distance, 175);
});

test('native bridge receives JSON and browser gets same payload', () => {
  const received = [], browser = [];
  globalThis.window = { ReactNativeWebView: { postMessage: s => received.push(JSON.parse(s)) }, dispatchEvent: e => browser.push(e.detail) };
  const message = sendToKikoo('game_over', { score: 123, distance: 123 });
  assert.deepEqual(received, [message]); assert.deepEqual(browser, [message]);
  assert.equal(message.gameId, 'sled-surfers');
  assert.equal(typeof message.timestamp, 'number');
  delete globalThis.window;
});

test('real restart ends old run before reset; silent reset emits no new start', () => {
  const { game, events } = fixture();
  Object.assign(game, {
    map: { courseLength: 2000 },
    player: { userData: {}, position: { set: noop }, rotation: { set: noop } },
    obstacles: [], collectibles: [], ramps: [],
  });
  for (const method of ['_buildFinishLine', '_buildMountainBlocks', '_clearScenery',
    '_spawnSideDecor', '_clearConfetti', '_setBiome', '_clearCrossStreets',
    '_resetSnowTrail', '_spawnCrossStreet', '_spawnRamp', '_spawnLaneObstacle',
    '_spawnPlaceholderCoin', '_zHasCrossStreet']) game[method] = noop;
  game.start(); const id = events[0].data.sessionId;
  game.distance = 150; game.score = 20; game.coins = 2;
  game._showGameOverScreen(); game.restart();
  assert.deepEqual(events.slice(-2).map(e => e.event), ['game_over', 'game_start']);
  assert.equal(events.at(-2).data.distance, 150);
  assert.equal(events.at(-2).data.coins, 2);
  assert.equal(events.at(-1).data.distance, 0);
  assert.equal(events.at(-1).data.coins, 0);
  assert.notEqual(events.at(-1).data.sessionId, id);
  game.distance = 100; game.kikoo.progress(game);
  assert.equal(events.at(-1).data.milestone, 100);
  const starts = events.filter(e => e.event === 'game_start').length;
  game.restart({ silent: true });
  assert.equal(events.filter(e => e.event === 'game_start').length, starts);
});

test('browser-only and failing native bridge do not throw', () => {
  const browser = [];
  globalThis.window = { dispatchEvent: e => browser.push(e.detail) };
  sendToKikoo('game_start');
  window.ReactNativeWebView = { postMessage: () => { throw Error('disconnected'); } };
  const warn = console.warn; console.warn = noop;
  try { assert.doesNotThrow(() => sendToKikoo('game_over')); }
  finally { console.warn = warn; delete globalThis.window; }
  assert.equal(browser.length, 2);
});
