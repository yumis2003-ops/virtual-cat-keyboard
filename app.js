// --- Web Audio API のセットアップ ---
let audioCtx = null;
let masterGain = null;

// カフェBGM関係の変数
let bgmEnabled = false;
let rainNode = null;      // 雨音環境音用のノイズ源
let rainGain = null;
let bgmInterval = null;   // BGMメロディ生成用タイマー
let bgmActiveNodes = [];  // 現在再生中のBGM用オシレーター

// 物理キーのリピート防止用マップ
const activeKeys = new Map();

// 猫語翻訳用の語彙・状態
let translateMode = false;
const catWords = ["にゃ", "ん", "にゃー", "🐾", "！", "っ", "にゃん", "の", "。", "🐾"];
let catWordIndex = 0;

// キーボードのキーと音階（周波数）マッピング
// QWERTY配列の位置関係に基づいて周波数を配置し、タイピング時に心地よいメロディになるようにする
const keyFrequencyMap = {
  // 数字行 (高音域: 600Hz ~ 900Hz)
  '1': 600, '2': 630, '3': 660, '4': 690, '5': 720, '6': 750, '7': 780, '8': 810, '9': 840, '0': 870, '-': 900, '=': 930,
  // QWERTY行 (中高音域: 420Hz ~ 580Hz)
  'q': 420, 'w': 440, 'e': 460, 'r': 480, 't': 500, 'y': 520, 'u': 540, 'i': 550, 'o': 560, 'p': 580, '[': 600, ']': 620,
  // ASDF行 (中音域: 300Hz ~ 400Hz)
  'a': 300, 's': 315, 'd': 330, 'f': 345, 'g': 360, 'h': 375, 'j': 390, 'k': 400, 'l': 415, ';': 430, "'": 445,
  // ZXCV行 (低音域: 200Hz ~ 290Hz)
  'z': 200, 'x': 210, 'c': 220, 'v': 230, 'b': 240, 'n': 250, 'm': 260, ',': 270, '.': 280, '/': 290,
  // 特殊キー
  'enter': 450,
  'backspace': 180,
  'escape': 300
};

// 猫のデータ
const cats = {
  mike: { name: 'みけ', selector: '#cat-mike', bubbleSelector: '#bubble-mike' },
  siam: { name: 'しゃむ', selector: '#cat-siam', bubbleSelector: '#bubble-siam' },
  scottish: { name: 'すこ', selector: '#cat-scottish', bubbleSelector: '#bubble-scottish' },
  persia: { name: 'ぺるしゃ', selector: '#cat-persia', bubbleSelector: '#bubble-persia' },
  kuro: { name: 'くろ', selector: '#cat-kuro', bubbleSelector: '#bubble-kuro' }
};

// 猫たちの初期位置と状態
const catStates = {
  mike: { x: 20, y: 0, targetX: 20, baseBottom: 45, currentBottom: 45, originalLeft: 20 },
  siam: { x: 45, y: 0, targetX: 45, baseBottom: 45, currentBottom: 45, originalLeft: 45 },
  scottish: { x: 70, y: 0, targetX: 70, baseBottom: 45, currentBottom: 45, originalLeft: 70 },
  persia: { x: 32, y: 0, targetX: 32, baseBottom: 125, currentBottom: 125, originalLeft: 32 },
  kuro: { x: 78, y: 0, targetX: 78, baseBottom: 125, currentBottom: 125, originalLeft: 78 }
};

// おもちゃで遊んでいる状態
let toyActive = false;

// --- 初期化処理 ---
document.addEventListener('DOMContentLoaded', () => {
  setupDomEvents();
  loadDiaries();
  updateCatPositions();
  
  // 猫部屋エリア内をクリックしたときのインタラクション
  const catRoom = document.getElementById('catRoom');
  catRoom.addEventListener('click', (e) => {
    // もしおもちゃモードなら、じゃらしを振る
    if (toyActive) {
      playToyEffect(e);
      return;
    }
    
    // 猫をクリックした時に鳴かせる
    const catEl = e.target.closest('.cat-container');
    if (catEl) {
      initAudio();
      const breed = catEl.dataset.breed;
      triggerCatAction(breed);
    }
  });

  // 音声自動開始対策：どこかをクリックしたときに AudioContext を有効化
  document.body.addEventListener('click', () => {
    initAudio();
  }, { once: true });
});

// AudioContext の初期設定
function initAudio() {
  if (audioCtx) return;
  
  audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  masterGain = audioCtx.createGain();
  masterGain.gain.value = parseFloat(document.getElementById('vol-control').value);
  masterGain.connect(audioCtx.destination);
}

// --- DOMイベント設定 ---
function setupDomEvents() {
  const textarea = document.getElementById('cat-textarea');
  const feedBtn = document.getElementById('btn-feed');
  const toyBtn = document.getElementById('btn-toy');
  const bgmBtn = document.getElementById('btn-bgm');
  const volControl = document.getElementById('vol-control');
  const translateSwitch = document.getElementById('translate-switch');
  const saveBtn = document.getElementById('btn-save');
  const clearBtn = document.getElementById('btn-clear');
  const breedSelect = document.getElementById('breed-select');

  // テキストエリアへのタイピング
  textarea.addEventListener('keydown', handleTextAreaKeyDown);
  textarea.addEventListener('keyup', handleTextAreaKeyUp);
  
  // 画面全体でのキーボード連動 (テキストエリア外でも仮想キーボードが反応するように)
  window.addEventListener('keydown', (e) => {
    // input や textarea のイベントは個別に処理するため、ここではスルー
    if (document.activeElement === textarea) return;
    
    // escなどの無効化を防ぎつつ、仮想キーボードを光らせる
    const keyName = e.key.toLowerCase();
    const virtualKey = document.querySelector(`.key[data-key="${keyName}"]`);
    if (virtualKey) {
      e.preventDefault();
      textarea.focus();
      // keydownイベントを手動でtextareaにディスパッチ
      const event = new KeyboardEvent('keydown', {
        key: e.key,
        code: e.code,
        keyCode: e.keyCode,
        which: e.which,
        bubbles: true
      });
      textarea.dispatchEvent(event);
    }
  });

  // 仮想キーボードのマウスクリックイベント
  const keyboard = document.getElementById('keyboard');
  keyboard.addEventListener('mousedown', (e) => {
    const keyEl = e.target.closest('.key');
    if (!keyEl) return;
    
    const key = keyEl.dataset.key;
    if (!key) return;

    // 視覚的効果
    keyEl.classList.add('active');
    
    // 音声＆文字入力ロジックの実行
    triggerKeyAction(key);
  });

  keyboard.addEventListener('mouseup', (e) => {
    const keyEl = e.target.closest('.key');
    if (keyEl) {
      keyEl.classList.remove('active');
    }
    textarea.focus();
  });

  keyboard.addEventListener('mouseleave', (e) => {
    const keyEl = e.target.closest('.key');
    if (keyEl) {
      keyEl.classList.remove('active');
    }
  });

  // おやつボタン
  feedBtn.addEventListener('click', () => {
    initAudio();
    dropFood();
  });

  // じゃらしボタン
  toyBtn.addEventListener('click', () => {
    initAudio();
    toggleToyMode();
  });

  // BGMボタン
  bgmBtn.addEventListener('click', toggleBgm);

  // 音量スライダー
  volControl.addEventListener('input', (e) => {
    initAudio();
    if (masterGain) {
      masterGain.gain.value = parseFloat(e.target.value);
    }
  });

  // 翻訳トグル
  translateSwitch.addEventListener('change', (e) => {
    translateMode = e.target.checked;
    textarea.focus();
  });

  // メモ保存ボタン
  saveBtn.addEventListener('click', saveDiary);

  // メモクリア
  clearBtn.addEventListener('click', () => {
    textarea.value = '';
    updateCharCounter();
  });

  // テキスト変更時のカウンタ更新
  textarea.addEventListener('input', updateCharCounter);
}

// 文字数カウンタ更新
function updateCharCounter() {
  const textarea = document.getElementById('cat-textarea');
  const counter = document.getElementById('char-counter');
  counter.textContent = `${textarea.value.length} 文字`;
}

// --- キーボード入力イベントハンドラー ---
function handleTextAreaKeyDown(e) {
  const key = e.key.toLowerCase();
  
  // すでに押されているキー（長押しの重複防止）
  if (activeKeys.has(key)) {
    if (e.key !== 'Backspace' && e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'ArrowUp' && e.key !== 'ArrowDown') {
      e.preventDefault();
      return;
    }
  }
  
  activeKeys.set(key, true);

  // 仮想キーボードのアクティブ表示
  const virtualKey = document.querySelector(`.key[data-key="${key}"]`);
  if (virtualKey) {
    virtualKey.classList.add('active');
  }

  // 猫語翻訳モードの場合の入力置換
  if (translateMode) {
    // 文字入力キーのみを対象にする (a-z, 0-9, space, etc)
    // Backspace, Enter, 矢印などは通常挙動を維持
    if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      
      const word = catWords[catWordIndex];
      catWordIndex = (catWordIndex + 1) % catWords.length;
      
      // カーソル位置に文字を挿入
      const start = this.selectionStart;
      const end = this.selectionEnd;
      const text = this.value;
      this.value = text.substring(0, start) + word + text.substring(end);
      
      // カーソル位置を更新
      this.selectionStart = this.selectionEnd = start + word.length;
      updateCharCounter();
    }
  }

  // キーに応じた音声・アニメーションのアクションを実行
  triggerKeyAction(e.key);
}

function handleTextAreaKeyUp(e) {
  const key = e.key.toLowerCase();
  activeKeys.delete(key);

  const virtualKey = document.querySelector(`.key[data-key="${key}"]`);
  if (virtualKey) {
    virtualKey.classList.remove('active');
  }
}

// 仮想キーをクリックまたは物理キーを押した際の挙動
function triggerKeyAction(keyName) {
  initAudio();
  const lowerKey = keyName.toLowerCase();
  
  // 1. 鳴き声の再生
  let baseFreq = 350; // デフォルト周波数
  const breedSelect = document.getElementById('breed-select').value;
  let chosenBreed = breedSelect;
  
  // キーに応じた周波数マップの取得
  if (keyFrequencyMap[lowerKey]) {
    baseFreq = keyFrequencyMap[lowerKey];
  } else if (lowerKey.length === 1) {
    // マップにない1文字キーはアスキーコードから算出
    baseFreq = 200 + (lowerKey.charCodeAt(0) % 30) * 15;
  }

  // 猫の品種選定（「全員」の場合はキーに応じてローテーションまたはランダム）
  if (breedSelect === 'all') {
    const breeds = Object.keys(cats);
    // キーのアスキーコードを使って決定論的に猫を割り当てる
    const index = lowerKey.length === 1 ? lowerKey.charCodeAt(0) % breeds.length : Math.floor(Math.random() * breeds.length);
    chosenBreed = breeds[index];
  }

  if (lowerKey === ' ') {
    // スペースキーは喉をゴロゴロ鳴らす音（Purr）
    playPurr();
  } else {
    // それ以外のキーは「ニャー」
    playMeow(chosenBreed, baseFreq);
  }

  // 2. 猫のアニメーションリアクション
  triggerCatAction(chosenBreed);

  // 3. 特殊キーによるテキストエリア操作（仮想キーボード用）
  // 物理キーの場合はtextarea側がデフォルト処理するため、仮想キー経由のみここで反映
  if (document.activeElement !== document.getElementById('cat-textarea')) {
    const textarea = document.getElementById('cat-textarea');
    if (lowerKey === 'backspace') {
      textarea.value = textarea.value.slice(0, -1);
      updateCharCounter();
    } else if (lowerKey === 'enter') {
      textarea.value += '\n';
      updateCharCounter();
    } else if (lowerKey === ' ') {
      // 翻訳モードなら「🐾」などが入る、そうでなければ半角スペース
      if (translateMode) {
        const word = catWords[catWordIndex];
        catWordIndex = (catWordIndex + 1) % catWords.length;
        textarea.value += word;
      } else {
        textarea.value += ' ';
      }
      updateCharCounter();
    } else if (lowerKey.length === 1) {
      if (translateMode) {
        const word = catWords[catWordIndex];
        catWordIndex = (catWordIndex + 1) % catWords.length;
        textarea.value += word;
      } else {
        textarea.value += keyName;
      }
      updateCharCounter();
    }
  }
}

// 特定の猫を動かし、吹き出しを表示する
function triggerCatAction(breed) {
  const cat = cats[breed];
  if (!cat) return;

  const catEl = document.querySelector(cat.selector);
  const bubbleEl = document.querySelector(cat.bubbleSelector);

  if (!catEl || !bubbleEl) return;

  // ジャンプアニメーション
  catEl.classList.remove('cat-jump');
  void catEl.offsetWidth; // リフローを起こして再アニメーション
  catEl.classList.add('cat-jump');

  // 吹き出し表示
  const bubblesText = {
    mike: ["にゃ〜", "にゃっ", "にゃおん"],
    siam: ["ミャオ", "ミャッ！", "ミィー"],
    scottish: ["にゃ〜ん", "にゃぅ", "きゅ〜ん"],
    persia: ["ぬぁ〜", "ふにゃ", "うにゃ"],
    kuro: ["ニャッ！", "にゃ！", "みゃ！"]
  };
  
  const texts = bubblesText[breed];
  const randomText = texts[Math.floor(Math.random() * texts.length)];
  bubbleEl.textContent = randomText;
  
  bubbleEl.classList.add('active');
  
  // 300ms後に吹き出しを消す
  setTimeout(() => {
    bubbleEl.classList.remove('active');
  }, 400);
}

// --- 猫鳴き声シンセサイザー (Web Audio API) ---
function playMeow(breed, frequency) {
  if (!audioCtx) return;
  if (audioCtx.state === 'suspended') {
    audioCtx.resume();
  }

  const now = audioCtx.currentTime;
  const vol = parseFloat(document.getElementById('vol-control').value);
  if (vol === 0) return;

  // 1. 各ノードの作成
  const osc1 = audioCtx.createOscillator(); // 基音（三角波）
  const osc2 = audioCtx.createOscillator(); // 倍音（のこぎり波：猫の鳴き声にハスキー感を与える）
  const osc2Gain = audioCtx.createGain();
  const filter = audioCtx.createBiquadFilter(); // 口の開閉を模したフィルタ
  const gainNode = audioCtx.createGain();

  // 2. 接続
  osc1.connect(filter);
  osc2.connect(osc2Gain);
  osc2Gain.connect(filter);
  filter.connect(gainNode);
  gainNode.connect(masterGain);

  // 3. 品種ごとの音響パラメータ
  let duration = 0.5;
  let attack = 0.08;
  let decay = 0.15;
  let sustain = 0.7;
  let release = 0.15;
  let startFreq = frequency;
  let midFreq = frequency * 1.12;
  let endFreq = frequency * 0.92;
  let filterStart = 200;
  let filterMid = 1400;
  let filterEnd = 300;
  
  osc1.type = 'triangle';
  osc2.type = 'sawtooth';
  osc2Gain.gain.value = 0.12; // 倍音の割合

  let lfo = null;
  let lfoGain = null;

  switch (breed) {
    case 'mike': // 三毛猫：標準的な「ニャー」
      duration = 0.5;
      attack = 0.08;
      decay = 0.12;
      sustain = 0.6;
      release = 0.15;
      startFreq = frequency;
      midFreq = frequency * 1.15;
      endFreq = frequency * 0.9;
      filterStart = 300;
      filterMid = 1600;
      filterEnd = 400;
      break;

    case 'siam': // シャム猫：お上品で甲高い「ミャオ」
      duration = 0.35;
      attack = 0.04;
      decay = 0.1;
      sustain = 0.5;
      release = 0.1;
      startFreq = frequency * 1.3;
      midFreq = frequency * 1.45;
      endFreq = frequency * 1.25;
      filterStart = 500;
      filterMid = 2200;
      filterEnd = 600;
      osc2Gain.gain.value = 0.06; // すっきりした音
      break;

    case 'scottish': // スコティッシュ：甘えた震え声「にゃ〜ん」
      duration = 0.75;
      attack = 0.12;
      decay = 0.18;
      sustain = 0.65;
      release = 0.2;
      startFreq = frequency * 0.95;
      midFreq = frequency * 1.05;
      endFreq = frequency * 0.82;
      filterStart = 250;
      filterMid = 1100;
      filterEnd = 350;
      
      // ビブラート（甘えた震え）用のLFO
      lfo = audioCtx.createOscillator();
      lfoGain = audioCtx.createGain();
      lfo.frequency.value = 8.5; // 8.5Hzで震える
      lfoGain.gain.value = 6.0; // ピッチの揺れ幅
      lfo.connect(lfoGain);
      lfoGain.connect(osc1.frequency);
      lfoGain.connect(osc2.frequency);
      break;

    case 'persia': // ペルシャ：のんびりしたハスキーな「ぬぁ〜」
      duration = 0.85;
      attack = 0.15;
      decay = 0.25;
      sustain = 0.75;
      release = 0.22;
      startFreq = frequency * 0.75;
      midFreq = frequency * 0.82;
      endFreq = frequency * 0.7;
      filterStart = 150;
      filterMid = 800;
      filterEnd = 200;
      osc2.type = 'sawtooth';
      osc2Gain.gain.value = 0.22; // ハスキー感を高める
      break;

    case 'kuro': // 黒猫：短く活発な「ニャッ！」
      duration = 0.22;
      attack = 0.03;
      decay = 0.08;
      sustain = 0.45;
      release = 0.06;
      startFreq = frequency * 1.05;
      midFreq = frequency * 1.15;
      endFreq = frequency * 1.0;
      filterStart = 350;
      filterMid = 1900;
      filterEnd = 450;
      break;
  }

  // 4. ピッチ（周波数）エンベロープ
  osc1.frequency.setValueAtTime(startFreq, now);
  osc2.frequency.setValueAtTime(startFreq * 2, now); // 倍音は2倍

  osc1.frequency.exponentialRampToValueAtTime(midFreq, now + attack);
  osc2.frequency.exponentialRampToValueAtTime(midFreq * 2, now + attack);

  osc1.frequency.exponentialRampToValueAtTime(endFreq, now + duration - release);
  osc2.frequency.exponentialRampToValueAtTime(endFreq * 2, now + duration - release);

  // 5. フィルターエンベロープ (口の開閉スイープを再現)
  filter.type = 'lowpass';
  filter.Q.value = 3.5; // 少し共鳴を効かせる
  filter.frequency.setValueAtTime(filterStart, now);
  filter.frequency.exponentialRampToValueAtTime(filterMid, now + attack);
  filter.frequency.exponentialRampToValueAtTime(filterEnd, now + duration);

  // 6. 音量（アンプ）エンベロープ (ADSR)
  const maxVolume = 0.45; // 全体の音割れ防止
  gainNode.gain.setValueAtTime(0, now);
  gainNode.gain.linearRampToValueAtTime(maxVolume, now + attack);
  gainNode.gain.linearRampToValueAtTime(maxVolume * sustain, now + attack + decay);
  gainNode.gain.setValueAtTime(maxVolume * sustain, now + duration - release);
  gainNode.gain.linearRampToValueAtTime(0, now + duration);

  // 7. 発音開始と停止
  osc1.start(now);
  osc2.start(now);
  if (lfo) lfo.start(now);

  osc1.stop(now + duration + 0.1);
  osc2.stop(now + duration + 0.1);
  if (lfo) lfo.stop(now + duration + 0.1);
}

// 喉をゴロゴロ鳴らす音 (Purr) - スペースキー用
function playPurr() {
  if (!audioCtx) return;
  
  const now = audioCtx.currentTime;
  const vol = parseFloat(document.getElementById('vol-control').value);
  if (vol === 0) return;

  const duration = 0.6;
  const osc = audioCtx.createOscillator();
  const filter = audioCtx.createBiquadFilter();
  const gainNode = audioCtx.createGain();

  // ゴロゴロ感を出すための高速アンプ変調LFO
  const lfo = audioCtx.createOscillator();
  const lfoGain = audioCtx.createGain();
  
  lfo.frequency.value = 24; // 24Hzの高速振動
  lfoGain.gain.value = 0.8; // 変調の深さ

  osc.type = 'triangle';
  osc.frequency.value = 65; // 低周波（ゴロゴロ）

  filter.type = 'lowpass';
  filter.frequency.value = 120; // 超低域のみ通す

  // 接続
  lfo.connect(lfoGain);
  lfoGain.connect(gainNode.gain); // 音量を揺らす
  
  osc.connect(filter);
  filter.connect(gainNode);
  gainNode.connect(masterGain);

  // 音量フェード
  gainNode.gain.setValueAtTime(0.05 * vol, now); // LFOで変調されるので初期値を少し入れる
  gainNode.gain.linearRampToValueAtTime(0.12 * vol, now + 0.1);
  gainNode.gain.setValueAtTime(0.12 * vol, now + duration - 0.1);
  gainNode.gain.linearRampToValueAtTime(0, now + duration);

  lfo.start(now);
  osc.start(now);
  lfo.stop(now + duration);
  osc.stop(now + duration);
}

// --- カフェBGM (雨音＆オルゴール風アルペジオの自動生成) ---
function toggleBgm() {
  initAudio();
  const bgmBtn = document.getElementById('btn-bgm');
  
  if (bgmEnabled) {
    // BGM停止
    bgmEnabled = false;
    bgmBtn.textContent = "🔊 カフェBGM: オフ";
    bgmBtn.classList.remove('active');
    
    // 雨音フェードアウトして停止
    if (rainGain) {
      const now = audioCtx.currentTime;
      rainGain.gain.linearRampToValueAtTime(0, now + 1.0);
      setTimeout(() => {
        if (rainNode) {
          rainNode.disconnect();
          rainNode = null;
        }
      }, 1000);
    }
    
    // メロディループクリア
    clearInterval(bgmInterval);
    bgmInterval = null;
    
    // 再生中の音色停止
    bgmActiveNodes.forEach(node => {
      try { node.stop(); } catch(e) {}
    });
    bgmActiveNodes = [];
    
  } else {
    // BGM開始
    bgmEnabled = true;
    bgmBtn.textContent = "🔊 カフェBGM: オン";
    bgmBtn.classList.add('active');
    
    startRainSound();
    startMelodyGenerator();
  }
}

// 1. 環境音（雨音）の生成 (ホワイトノイズ + ローパスフィルター)
function startRainSound() {
  if (!audioCtx) return;
  
  const bufferSize = audioCtx.sampleRate * 2; // 2秒分
  const noiseBuffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
  const output = noiseBuffer.getChannelData(0);
  
  for (let i = 0; i < bufferSize; i++) {
    output[i] = Math.random() * 2 - 1; // ホワイトノイズ
  }
  
  rainNode = audioCtx.createBufferSource();
  rainNode.buffer = noiseBuffer;
  rainNode.loop = true;
  
  const filter = audioCtx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 400; // 雨音風にくぐもらせる
  
  rainGain = audioCtx.createGain();
  rainGain.gain.setValueAtTime(0, audioCtx.currentTime);
  rainGain.gain.linearRampToValueAtTime(0.015, audioCtx.currentTime + 2.0); // 非常に小さな音量
  
  rainNode.connect(filter);
  filter.connect(rainGain);
  rainGain.connect(audioCtx.destination); // マスターボリューム非依存で極小で流す
  
  rainNode.start();
}

// 2. 穏やかなオルゴール調メロディの自動生成 (循環コード進行)
function startMelodyGenerator() {
  // 進行：Fmaj7 -> G6 -> Em7 -> Am7 (日本のポップスで最も心地よいとされる循環コード進行)
  const progressions = [
    [349.23, 440.00, 523.25, 659.25], // Fmaj7 (F4, A4, C5, E5)
    [392.00, 493.88, 587.33, 739.99], // G6/7 (G4, B4, D5, F#5)
    [329.63, 392.00, 493.88, 587.33], // Em7 (E4, G4, B4, D5)
    [440.00, 523.25, 659.25, 783.99]  // Am7 (A4, C5, E5, G5)
  ];
  
  let chordIndex = 0;
  
  function playChordStep() {
    if (!bgmEnabled) return;
    const now = audioCtx.currentTime;
    const chord = progressions[chordIndex];
    chordIndex = (chordIndex + 1) % progressions.length;
    
    // 和音のアルペジオ（パラパラと優しくずらして発音）
    chord.forEach((freq, idx) => {
      const noteDelay = idx * 0.25; // 0.25秒ずつずらす
      playBgmNote(freq, now + noteDelay);
    });
  }
  
  playChordStep();
  // 5秒ごとに次のコードを奏でる
  bgmInterval = setInterval(playChordStep, 5000);
}

// 単音のオルゴール音合成 (サイン波 + 減衰ディレイ)
function playBgmNote(freq, time) {
  if (!audioCtx || !bgmEnabled) return;

  const osc = audioCtx.createOscillator();
  const gainNode = audioCtx.createGain();
  const delay = audioCtx.createDelay();
  const feedback = audioCtx.createGain();

  osc.type = 'sine';
  osc.frequency.setValueAtTime(freq, time);

  // ディレイエフェクトで温かみを出す
  delay.delayTime.value = 0.35;
  feedback.gain.value = 0.4; // 反響音量

  gainNode.gain.setValueAtTime(0, time);
  gainNode.gain.linearRampToValueAtTime(0.05, time + 0.05); // 非常にやさしいアタック
  gainNode.gain.exponentialRampToValueAtTime(0.0001, time + 2.0); // 長いリリース

  // 接続
  osc.connect(gainNode);
  gainNode.connect(audioCtx.destination);
  
  // ディレイ接続 (エコー)
  gainNode.connect(delay);
  delay.connect(feedback);
  feedback.connect(delay);
  delay.connect(audioCtx.destination);

  osc.start(time);
  osc.stop(time + 2.2);

  bgmActiveNodes.push(osc);
  // メモリ解放用に配列から除外
  setTimeout(() => {
    const idx = bgmActiveNodes.indexOf(osc);
    if (idx > -1) bgmActiveNodes.splice(idx, 1);
  }, 3000);
}

// --- インタラクティブアニメーション（おやつ・ねこじゃらし） ---

// 猫たちの画面上の位置を更新する
function updateCatPositions() {
  Object.keys(cats).forEach(breed => {
    const cat = cats[breed];
    const state = catStates[breed];
    const catEl = document.querySelector(cat.selector);
    
    if (catEl) {
      catEl.style.left = `${state.x}%`;
      catEl.style.bottom = `${state.currentBottom}px`;
    }
  });
}

// 1. おやつをあげるアクション
function dropFood() {
  const catRoom = document.getElementById('catRoom');
  const dropZone = document.getElementById('item-drop-zone');
  
  // ランダムな落下X座標 (10% ~ 90%)
  const dropXPercent = 10 + Math.random() * 80;
  
  // カリカリのDOM生成
  const food = document.createElement('div');
  food.className = 'food-particle';
  food.style.left = `${dropXPercent}%`;
  food.style.top = `0px`;
  dropZone.appendChild(food);
  
  // 落下アニメーションの実行 (JSで座標操作)
  const tatamiHeight = 60;
  const roomHeight = catRoom.offsetHeight;
  const targetY = roomHeight - tatamiHeight - 8; // 畳の少し上
  
  setTimeout(() => {
    food.style.transform = `translateY(${targetY}px)`;
  }, 50);

  // 猫たちが集まってくるロジック (約600ms後に着地)
  setTimeout(() => {
    Object.keys(catStates).forEach(breed => {
      const state = catStates[breed];
      const cat = cats[breed];
      const catEl = document.querySelector(cat.selector);
      
      // 猫ごとに少しずれた目標地点（重ならないように）
      const offset = (Math.random() - 0.5) * 8; // 最大±4%
      state.targetX = dropXPercent + offset;
      
      // キャットタワーにいる猫も、おやつのために床（畳）に降りてくる！
      state.currentBottom = 45; // 畳レベルへ
      
      if (catEl) {
        catEl.classList.add('cat-walk');
      }
    });
    
    // 猫の移動アニメーション（スムーズな歩行）
    animateCatsWalk(() => {
      // 全員集まったらもぐもぐ
      setTimeout(() => {
        // おやつを消す
        food.style.opacity = '0';
        setTimeout(() => food.remove(), 200);
        
        // 猫たちがおいしそうに鳴く
        Object.keys(cats).forEach(breed => {
          const catEl = document.querySelector(cats[breed].selector);
          if (catEl) {
            catEl.classList.remove('cat-walk');
          }
          triggerCatAction(breed);
        });
        
        // 喉鳴らし音を小さく再生
        playPurr();
        
        // 2秒後、猫たちが本来の自分の居場所に戻る
        setTimeout(returnCatsToOrigin, 2000);
      }, 800);
    });
  }, 600);
}

// 猫を歩行移動させる（イージング風）
function animateCatsWalk(callback) {
  let steps = 0;
  const maxSteps = 30;
  
  const walkInterval = setInterval(() => {
    steps++;
    let arrived = true;
    
    Object.keys(catStates).forEach(breed => {
      const state = catStates[breed];
      const diffX = state.targetX - state.x;
      
      // 徐々に近づける
      if (Math.abs(diffX) > 0.5) {
        state.x += diffX * 0.15;
        arrived = false;
      }
      
      // 縦方向（キャットタワーから降りる）も徐々に近づける
      const diffY = state.currentBottom - parseFloat(document.querySelector(cats[breed].selector).style.bottom);
      if (Math.abs(diffY) > 1) {
        state.currentBottom = state.currentBottom; // ターゲットに設定済み
      }
    });
    
    updateCatPositions();
    
    if (arrived || steps >= maxSteps) {
      clearInterval(walkInterval);
      if (callback) callback();
    }
  }, 40);
}

// 猫を元の場所に戻す
function returnCatsToOrigin() {
  Object.keys(catStates).forEach(breed => {
    const state = catStates[breed];
    const catEl = document.querySelector(cats[breed].selector);
    
    state.targetX = state.originalLeft;
    state.currentBottom = state.baseBottom; // タワーにいる猫はタワーに戻る
    
    if (catEl) {
      catEl.classList.add('cat-walk');
    }
  });
  
  animateCatsWalk(() => {
    Object.keys(cats).forEach(breed => {
      const catEl = document.querySelector(cats[breed].selector);
      if (catEl) {
        catEl.classList.remove('cat-walk');
      }
    });
  });
}

// 2. ねこじゃらしモードのON/OFF
function toggleToyMode() {
  const toyBtn = document.getElementById('btn-toy');
  const catRoom = document.getElementById('catRoom');
  
  if (toyActive) {
    toyActive = false;
    toyBtn.textContent = "🌾 ねこじゃらしで遊ぶ";
    toyBtn.classList.remove('active');
    catRoom.style.cursor = 'default';
    catRoom.removeEventListener('mousemove', handleToyMouseMove);
    returnCatsToOrigin();
  } else {
    toyActive = true;
    toyBtn.textContent = "🌾 じゃらしモード中！";
    toyBtn.classList.add('active');
    // カーソルをじゃらしの絵文字にする
    catRoom.style.cursor = 'url("data:image/svg+xml;utf8,<svg xmlns=\'http://www.w3.org/2000/svg\' width=\'32\' height=\'32\' style=\'font-size:24px\'><text y=\'24\'>🌾</text></svg>") 16 16, pointer';
    catRoom.addEventListener('mousemove', handleToyMouseMove);
  }
}

// 猫たちがじゃらしの動きを追う
function handleToyMouseMove(e) {
  if (!toyActive) return;
  
  const catRoom = document.getElementById('catRoom');
  const rect = catRoom.getBoundingClientRect();
  const mouseXPercent = ((e.clientX - rect.left) / rect.width) * 100;
  
  // 各猫をマウスに少しずつ近づける
  Object.keys(catStates).forEach(breed => {
    const state = catStates[breed];
    // 遠すぎる猫だけ寄ってくるように閾値を設ける
    const diff = mouseXPercent - state.x;
    
    // 猫の性格によって追従スピードや範囲を変える
    let trackingFactor = 0.03; // デフォルト
    if (breed === 'kuro') trackingFactor = 0.07; // 黒猫はすばしっこい
    if (breed === 'persia') trackingFactor = 0.01; // ペルシャはのんびり
    
    state.x += diff * trackingFactor;
    
    const catEl = document.querySelector(cats[breed].selector);
    if (catEl) {
      catEl.classList.add('cat-walk');
    }
  });
  
  updateCatPositions();
}

// じゃらしをクリックした時の派手な反応
function playToyEffect(e) {
  const catRoom = document.getElementById('catRoom');
  const rect = catRoom.getBoundingClientRect();
  const clickX = e.clientX - rect.left;
  const clickY = e.clientY - rect.top;
  
  // 1. エフェクト生成
  const effect = document.createElement('div');
  effect.className = 'toy-effect';
  effect.style.left = `${clickX - 20}px`;
  effect.style.top = `${clickY - 20}px`;
  effect.innerHTML = '✨🐾';
  effect.style.fontSize = '24px';
  catRoom.appendChild(effect);
  
  setTimeout(() => effect.remove(), 500);
  
  // 2. 一番近い猫が大喜びでジャンプする
  let closestBreed = null;
  let minDistance = 999;
  const clickXPercent = (clickX / rect.width) * 100;
  
  Object.keys(catStates).forEach(breed => {
    const dist = Math.abs(catStates[breed].x - clickXPercent);
    if (dist < minDistance) {
      minDistance = dist;
      closestBreed = breed;
    }
  });
  
  if (closestBreed && minDistance < 20) {
    // 近くに猫がいれば
    const state = catStates[closestBreed];
    const catEl = document.querySelector(cats[closestBreed].selector);
    
    // 大ジャンプアニメーション
    if (catEl) {
      catEl.style.transform = 'scale(1.2)';
      triggerCatAction(closestBreed);
      
      setTimeout(() => {
        catEl.style.transform = 'scale(1.0)';
      }, 300);
    }
  }
}

// --- メモ（連絡帳）の保存・LocalStorage 管理 ---

function saveDiary() {
  const textarea = document.getElementById('cat-textarea');
  const content = textarea.value.trim();
  
  if (!content) {
    alert("メモが空っぽにゃ。何か入力してにゃ！");
    return;
  }
  
  const now = new Date();
  const dateStr = `${now.getFullYear()}/${String(now.getMonth()+1).padStart(2,'0')}/${String(now.getDate()).padStart(2,'0')} ${String(now.getHours()).padStart(2,'0')}:${String(now.getMinutes()).padStart(2,'0')}`;
  
  const diaryItem = {
    id: Date.now(),
    date: dateStr,
    content: content
  };
  
  let diaries = JSON.parse(localStorage.getItem('cat_diaries') || '[]');
  diaries.unshift(diaryItem); // 新しい順に先頭に追加
  
  localStorage.setItem('cat_diaries', JSON.stringify(diaries));
  
  // 画面更新
  loadDiaries();
  
  // 保存完了アニメーション（猫が跳ねて喜ぶ）
  Object.keys(cats).forEach(breed => triggerCatAction(breed));
  
  // テキストエリアをクリア
  textarea.value = '';
  updateCharCounter();
}

function loadDiaries() {
  const diaryList = document.getElementById('diaryList');
  const diaries = JSON.parse(localStorage.getItem('cat_diaries') || '[]');
  
  if (diaries.length === 0) {
    diaryList.innerHTML = '<p class="empty-message">まだ思い出がありません。メモを保存してにゃ。</p>';
    return;
  }
  
  diaryList.innerHTML = '';
  diaries.forEach(item => {
    const card = document.createElement('div');
    card.className = 'diary-card';
    
    // 改行をbrに置換し、エスケープして表示
    const escapedContent = escapeHtml(item.content).replace(/\n/g, '<br>');
    
    card.innerHTML = `
      <div class="diary-info">
        <div class="diary-content">${escapedContent}</div>
        <div class="diary-time">🐾 ${item.date}</div>
      </div>
      <button class="btn-delete-diary" onclick="deleteDiary(${item.id})">🗑️</button>
    `;
    
    diaryList.appendChild(card);
  });
}

// グローバル関数として登録して onclick で呼べるようにする
window.deleteDiary = function(id) {
  let diaries = JSON.parse(localStorage.getItem('cat_diaries') || '[]');
  diaries = diaries.filter(item => item.id !== id);
  localStorage.setItem('cat_diaries', JSON.stringify(diaries));
  loadDiaries();
};

function escapeHtml(str) {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
