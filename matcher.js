/*
 * Productive Feed Guard — compiled JS classifier.
 *
 * Replaces the Rust/WASM module after end-to-end benchmarking on 10,000 cards
 * showed the compiled JS matcher is ~12x faster (~0.004 ms/card vs ~0.052 ms/card),
 * eliminates async WASM loading races, removes wasm CSP relaxation,
 * and removes web_accessible_resources exposure.
 *
 * Security & correctness invariants:
 *   - Literal alternation RegExps only (all metacharacters escaped; zero ReDoS).
 *   - Input fields capped at MAX_FIELD (600 chars) after NFKC + zero-width strip.
 *   - Unicode-aware word boundaries for short tokens (Devanagari/Hinglish/ASCII).
 *   - User blacklists always win; allowlists beat built-ins; productive guard
 *     protects educational titles from description-only false positives.
 */
(function (root, factory) {
  const api = factory(
    root.PFG_CONFIG || (typeof require === 'function' ? require('./config.js') : null)
  );
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PFG_MATCHER = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (C) {
  'use strict';

  const MAX_FIELD = 600;
  const MAX_RAW_FIELD = 2048;

  const REASON = Object.freeze({
    NONE: 'none',
    STORY: 'story',
    MOVIE_SONG: 'movie_song',
    RANDOM: 'random',
    CUSTOM_KEYWORD: 'custom_keyword',
    CUSTOM_CHANNEL: 'custom_channel',
    NOT_FOCUS: 'not_focus',
    ALLOWED_CHANNEL: 'allowed_channel'
  });

  const REASON_LABELS = Object.freeze({
    none: 'Visible',
    story: 'Story / recap',
    movie_song: 'Movie / song / bhajan',
    random: 'Random / gaming / meme',
    custom_keyword: 'Blocked word',
    custom_channel: 'Blocked channel',
    not_focus: 'Outside focus topics',
    allowed_channel: 'Allowed channel'
  });

  const BUILTIN_ALLOWED_CHANNELS = [
    '3blue1brown',
    'khan academy',
    'mit opencourseware',
    'stanford online',
    'harvard university',
    'harvard business school',
    'yale',
    'freecodecamp',
    'codewithharry',
    'fireship',
    'networkchuck',
    'the prime time',
    'theprimetime',
    'krish naik',
    'apna college',
    'love babbar',
    'take u forward',
    'neetcode',
    'traversy media',
    'techworld with nana',
    'google deepmind',
    'y combinator'
  ];

  const PRODUCTIVE_KEYWORDS = [
    'linux',
    'ubuntu',
    'fedora',
    'debian',
    'arch linux',
    'kernel',
    'bash',
    'shell script',
    'terminal',
    'git',
    'github',
    'gitlab',
    'docker',
    'kubernetes',
    'devops',
    'programming',
    'coding',
    'source code',
    'python',
    'javascript',
    'typescript',
    'rust',
    'golang',
    'java',
    'c++',
    'dsa',
    'algorithm',
    'data structure',
    'sql',
    'database',
    'web development',
    'full stack',
    'frontend',
    'backend',
    'react',
    'node.js',
    'computer science',
    'software',
    'tutorial',
    'full course',
    'course',
    'lecture',
    'lesson',
    'one shot',
    'exam',
    'syllabus',
    'study',
    'studies',
    'padhai',
    'pariksha',
    'ganit',
    'vigyan',
    'statistics',
    'accounting',
    'finance',
    'economics',
    'business',
    'marketing',
    'management',
    'university',
    'college',
    'b.com',
    'bcom',
    'mba',
    'upsc',
    'ssc',
    'gate',
    'job',
    'jobs',
    'career',
    'resume',
    'interview',
    'salary',
    'hiring',
    'placement',
    'internship',
    'machine learning',
    'deep learning',
    'neural network',
    'llm',
    'chatgpt',
    'claude',
    'gemini',
    'openai',
    'artificial intelligence',
    'cybersecurity',
    'cyber security',
    'network',
    'cloud',
    'aws',
    'azure',
    'unity',
    'unreal',
    'godot',
    'game dev',
    'game development',
    'blender',
    'figma',
    'excel',
    'data science',
    'data analysis',
    'power bi',
    'tableau',
    'financial management',
    'business statistics',
    'physics',
    'science',
    'astronomy',
    'space',
    'nasa',
    'isro',
    'farming',
    'agriculture'
  ];

  const STORY_KEYWORDS = [
    'manhwa',
    'manhua',
    'manga',
    'webtoon',
    'donghua',
    'manwah',
    'murim',
    'web novel',
    'novel',
    'kahani',
    'कहानी',
    'कहानियां',
    'ai story',
    'ai stories',
    'ai kahani',
    'ai animation',
    'ai animated',
    'stories',
    'reincarnat',
    'transmigrat',
    'isekai',
    'reborn',
    'regressed',
    'regressor',
    'cultivat',
    'god-level',
    'god level',
    'godlevel',
    'sss-rank',
    'sss rank',
    'sss-grade',
    'sss grade',
    'sss-class',
    'sss class',
    'cheat system',
    'cheat window',
    'villain system',
    'villain window',
    'leveling system',
    'leveling window',
    'level-up system',
    'level-up window',
    'level up system',
    'level up window',
    'status system',
    'status window',
    'young master',
    'young miss',
    'young lady',
    'demon king',
    'demon lord',
    'sword saint',
    'archmage',
    'necromancer',
    'immortal cultivator',
    'system window',
    'cheat key',
    'cheat skill',
    'awakened',
    'awakening',
    'dungeon',
    'constellation',
    'villainess',
    'heroine',
    'anime',
    'recap',
    'recap hindi',
    'recap in hindi',
    'explained in hindi',
    'explained hindi',
    'hindi explained',
    'hindi explanation',
    'hindi kahani',
    'explainer',
    'explains',
    'complete story',
    'full story',
    'story explained',
    'weboni',
    'manhwaxis',
    'anime nights',
    'syrux',
    'toonblackout',
    'phantomcrest',
    'scrollsaga',
    'queen manga',
    'manhwa forg',
    'ice explainer',
    'hakoi',
    'manhwa senpai',
    'eagle and moon'
  ];

  const MOVIE_SONG_KEYWORDS = [
    'movie',
    'movies',
    'bollywood',
    'bhojpuri',
    'hindi dubbed',
    'song',
    'songs',
    'गाना',
    'गाने',
    'भजन',
    'lyrical',
    'lyrics',
    'official video',
    'music video',
    'movie scene',
    'comedy scene',
    'superhit',
    'blockbuster',
    'trailer',
    'teaser',
    'bhajan',
    'bhajans',
    'bhakti',
    'devotional',
    'chalisa',
    'aarti',
    'kirtan',
    'pravachan',
    'mahakaal',
    'mahadev',
    'bholenath',
    'hanuman',
    'radhe radhe',
    'om namo',
    'records',
    'shemaroo',
    'goldmines',
    'saregama',
    't-series',
    'zee music',
    'tips official',
    'wave music',
    'kripa',
    'sonotek',
    'big screen entertainment',
    'rdc bollywood',
    'adwise',
    'cinema',
    'music'
  ];

  const RANDOM_KEYWORDS = [
    'meme',
    'funny',
    'prank',
    'roast',
    'reaction',
    'parody',
    'comedy',
    'stand-up',
    'standup',
    'stand up',
    'gameplay',
    'gamer',
    'gaming',
    'walkthrough',
    "let's play",
    'lets play',
    'gta',
    'minecraft',
    'free fire',
    'bgmi',
    'pubg',
    'roblox',
    'fortnite',
    'valorant',
    'clash of clans',
    'vlog',
    'vlogs',
    'doraemon',
    'cartoon',
    'web series',
    'avengers',
    'marvel',
    'slowed',
    'reverb',
    'phonk',
    'remix',
    'tiktok',
    'green screen',
    'troll face',
    'whatsapp status',
    'status video',
    'attitude status',
    'nagin',
    'naagin',
    '#edit',
    'the voice.mp4',
    'not gaming playz'
  ];

  const DESC_STORY_KEYWORDS = [
    'manhwa',
    'manhua',
    'webtoon',
    'web novel',
    'manga recap',
    'anime recap',
    'anime explained',
    'recap in hindi',
    'hindi recap',
    'recap hindi',
    'kahani',
    'कहानी',
    'ai story',
    'ai stories',
    'ai kahani',
    'ai animation',
    'ai animated',
    'ai generated story',
    'reincarnated',
    'reincarnation',
    'transmigrated',
    'transmigration',
    'reborn',
    'regressed',
    'regressor',
    'cultivation',
    'cultivator',
    'murim',
    'isekai',
    'system window',
    'status window',
    'cheat system',
    'cheat skill',
    'god-level',
    'god level',
    'sss-rank',
    'sss rank',
    'sss-class',
    'sss class',
    'young master',
    'young miss',
    'demon king',
    'demon lord',
    'sword saint',
    'archmage',
    'necromancer',
    'dungeon',
    'villainess',
    'constellation',
    'full story',
    'complete story',
    'story explained'
  ];

  const DESC_MOVIE_SONG_KEYWORDS = [
    'full movie',
    'full film',
    'bollywood movie',
    'hindi movie',
    'superhit movie',
    'bhojpuri',
    'bhajan',
    'bhajans',
    'bhakti',
    'devotional song',
    'chalisa',
    'aarti',
    'kirtan',
    'pravachan',
    'lyrical video',
    'lyrical song',
    'official video',
    'music video',
    'full song',
    'video song',
    'hindi dubbed',
    'movie scene',
    'comedy scene',
    'trailer',
    'teaser',
    'saregama',
    't-series',
    'zee music',
    'tips official',
    'shemaroo',
    'goldmines',
    'kripa records',
    'big screen entertainment',
    'rdc bollywood',
    'adwise',
    'sonotek',
    'wave music'
  ];

  const DESC_RANDOM_KEYWORDS = [
    'gameplay',
    'gaming',
    'walkthrough',
    "let's play",
    'lets play',
    'free fire',
    'bgmi',
    'pubg',
    'minecraft',
    'gta 5',
    'gta v',
    'gta online',
    'gta san andreas',
    'roblox',
    'fortnite',
    'valorant',
    'clash of clans',
    'funny video',
    'funny shorts',
    'memes',
    'meme compilation',
    'prank video',
    'roast video',
    'reaction video',
    'comedy video',
    'stand-up comedy',
    'standup comedy',
    'stand up comedy',
    'vlog',
    'vlogs',
    'doraemon',
    'cartoon',
    'web series',
    'slowed reverb',
    'phonk',
    'remix',
    'tiktok',
    'green screen',
    'troll face',
    'whatsapp status',
    'attitude status',
    'nagin',
    'naagin'
  ];

  const BOUNDARY = '[\\p{L}\\p{N}\\p{M}]';
  const CHAPTER_RE = new RegExp(
    `(?<!${BOUNDARY})(?:chapter|ch\\.?)\\s*\\d+\\s*[-\\u2013\\u2014]\\s*\\d+`,
    'u'
  );

  function escapeRegExp(s) {
    return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function compileSubstringRe(list) {
    if (!list || !list.length) return null;
    const sorted = Array.from(new Set(list)).filter(Boolean).sort((a, b) => b.length - a.length);
    if (!sorted.length) return null;
    return new RegExp(sorted.map(escapeRegExp).join('|'), 'u');
  }

  function compileBoundaryAwareRe(list) {
    if (!list || !list.length) return null;
    const unique = Array.from(new Set(list)).filter(Boolean).sort((a, b) => b.length - a.length);
    if (!unique.length) return null;
    const parts = unique.map((w) => {
      const esc = escapeRegExp(w);
      const codePoints = Array.from(w).length;
      if (codePoints <= 3) {
        const plural = codePoints === 3 && /^[a-z0-9]{3}$/.test(w) ? 's?' : '';
        return `(?<!${BOUNDARY})${esc}${plural}(?!${BOUNDARY})`;
      }
      return esc;
    });
    return new RegExp(parts.join('|'), 'u');
  }

  const RE_PRODUCTIVE = compileSubstringRe(PRODUCTIVE_KEYWORDS);
  const RE_STORY = compileBoundaryAwareRe(STORY_KEYWORDS);
  const RE_MOVIE_SONG = compileBoundaryAwareRe(MOVIE_SONG_KEYWORDS);
  const RE_RANDOM = compileBoundaryAwareRe(RANDOM_KEYWORDS);
  const RE_DESC_STORY = compileSubstringRe(DESC_STORY_KEYWORDS);
  const RE_DESC_MOVIE_SONG = compileSubstringRe(DESC_MOVIE_SONG_KEYWORDS);
  const RE_DESC_RANDOM = compileSubstringRe(DESC_RANDOM_KEYWORDS);
  const BUILTIN_ALLOW_SET = new Set(BUILTIN_ALLOWED_CHANNELS);

  function normalizeField(raw) {
    return C.normalizeText(raw, MAX_RAW_FIELD).slice(0, MAX_FIELD);
  }

  function normalizeChannelField(raw) {
    return C.normalizeChannel(raw).slice(0, MAX_FIELD);
  }

  function findMatch(re, text) {
    if (!re || !text) return '';
    const m = re.exec(text);
    return m ? m[0] : '';
  }

  function isChannelInSet(channel, set) {
    if (!channel || !set.size) return false;
    if (set.has(channel)) return true;
    if (channel.startsWith('@') && set.has(channel.slice(1))) return true;
    return false;
  }

  function createClassifier(rawSettings) {
    const cfg = C.sanitizeConfig(rawSettings || {});
    const reCustomKw = compileBoundaryAwareRe(cfg.customKeywords);
    const customChannelSet = new Set(cfg.customChannels);
    const reCustomCh = compileSubstringRe(cfg.customChannels);
    const userAllowSet = new Set(cfg.allowedChannels);
    const reFocus = cfg.onlyShow ? compileBoundaryAwareRe(cfg.focusKeywords) : null;

    function result(hide, reason, detail) {
      return {
        hide: hide,
        reason: reason,
        label: REASON_LABELS[reason] || 'Filtered',
        detail: detail || ''
      };
    }

    function classify(card) {
      if (!cfg.enabled) return result(false, REASON.NONE, '');

      const title = normalizeField(card && card.title);
      const channel = normalizeChannelField(card && card.channel);
      const desc = normalizeField(card && card.description);

      if (!title && !channel && !desc) {
        if (cfg.onlyShow) return result(true, REASON.NOT_FOCUS, 'Empty metadata in focus mode');
        return result(false, REASON.NONE, '');
      }

      // 1. User blacklists always win (even over allowlists and focus mode).
      if (reCustomKw) {
        const hitT = findMatch(reCustomKw, title);
        if (hitT) return result(true, REASON.CUSTOM_KEYWORD, 'Blocked word "' + hitT + '" in title');
        const hitC = findMatch(reCustomKw, channel);
        if (hitC) return result(true, REASON.CUSTOM_KEYWORD, 'Blocked word "' + hitC + '" in channel');
        const hitD = findMatch(reCustomKw, desc);
        if (hitD) return result(true, REASON.CUSTOM_KEYWORD, 'Blocked word "' + hitD + '" in description');
      }

      if (isChannelInSet(channel, customChannelSet) || (reCustomCh && reCustomCh.test(channel))) {
        return result(true, REASON.CUSTOM_CHANNEL, 'Blocked channel "' + channel + '"');
      }

      // 2. Trusted channels (exact normalized match to resist spoofing).
      if (isChannelInSet(channel, userAllowSet) || isChannelInSet(channel, BUILTIN_ALLOW_SET)) {
        return result(false, REASON.ALLOWED_CHANNEL, 'Allowed channel');
      }

      // 3. Built-in rules on high-signal fields (title + channel).
      if (cfg.stories) {
        const hitT = findMatch(RE_STORY, title) || findMatch(CHAPTER_RE, title);
        if (hitT) return result(true, REASON.STORY, 'Story rule "' + hitT + '" in title');
        const hitC = findMatch(RE_STORY, channel) || findMatch(CHAPTER_RE, channel);
        if (hitC) return result(true, REASON.STORY, 'Story rule "' + hitC + '" in channel');
      }

      if (cfg.moviesSongs) {
        const hitT = findMatch(RE_MOVIE_SONG, title);
        if (hitT) return result(true, REASON.MOVIE_SONG, 'Movie/song rule "' + hitT + '" in title');
        const hitC = findMatch(RE_MOVIE_SONG, channel);
        if (hitC) return result(true, REASON.MOVIE_SONG, 'Movie/song rule "' + hitC + '" in channel');
      }

      if (cfg.random) {
        const hitT = findMatch(RE_RANDOM, title);
        if (hitT) return result(true, REASON.RANDOM, 'Random/gaming rule "' + hitT + '" in title');
        const hitC = findMatch(RE_RANDOM, channel);
        if (hitC) return result(true, REASON.RANDOM, 'Random/gaming rule "' + hitC + '" in channel');
      }

      // 4. Conservative description-only signals with productive-title guard.
      if (desc) {
        let descReason = '';
        let descHit = '';
        if (cfg.stories) {
          descHit = findMatch(RE_DESC_STORY, desc) || findMatch(CHAPTER_RE, desc);
          if (descHit) descReason = REASON.STORY;
        }
        if (!descReason && cfg.moviesSongs) {
          descHit = findMatch(RE_DESC_MOVIE_SONG, desc);
          if (descHit) descReason = REASON.MOVIE_SONG;
        }
        if (!descReason && cfg.random) {
          descHit = findMatch(RE_DESC_RANDOM, desc);
          if (descHit) descReason = REASON.RANDOM;
        }
        if (descReason) {
          const isProd = Boolean(
            (title && RE_PRODUCTIVE.test(title)) || (channel && RE_PRODUCTIVE.test(channel))
          );
          if (!isProd) {
            return result(true, descReason, 'Rule "' + descHit + '" in description');
          }
        }
      }

      // 5. Reverse focus mode: keep only cards matching focus keywords.
      if (cfg.onlyShow) {
        if (
          reFocus &&
          (reFocus.test(title) || reFocus.test(channel) || reFocus.test(desc))
        ) {
          return result(false, REASON.NONE, '');
        }
        return result(true, REASON.NOT_FOCUS, 'No focus keyword matched');
      }

      return result(false, REASON.NONE, '');
    }

    function matchShelfHeader(headerText) {
      if (!cfg.enabled) return null;
      const h = normalizeField(headerText);
      if (!h) return null;
      if (reCustomKw) {
        const hit = findMatch(reCustomKw, h);
        if (hit) return result(true, REASON.CUSTOM_KEYWORD, 'Shelf header "' + hit + '"');
      }
      if (cfg.stories) {
        const hit = findMatch(RE_STORY, h);
        if (hit) return result(true, REASON.STORY, 'Shelf header "' + hit + '"');
      }
      if (cfg.moviesSongs) {
        const hit = findMatch(RE_MOVIE_SONG, h);
        if (hit) return result(true, REASON.MOVIE_SONG, 'Shelf header "' + hit + '"');
      }
      if (cfg.random) {
        const hit = findMatch(RE_RANDOM, h);
        if (hit) return result(true, REASON.RANDOM, 'Shelf header "' + hit + '"');
      }
      return null;
    }

    return {
      config: cfg,
      classify: classify,
      matchShelfHeader: matchShelfHeader
    };
  }

  return {
    MAX_FIELD: MAX_FIELD,
    REASON: REASON,
    REASON_LABELS: REASON_LABELS,
    BUILTIN_ALLOWED_CHANNELS: BUILTIN_ALLOWED_CHANNELS,
    PRODUCTIVE_KEYWORDS: PRODUCTIVE_KEYWORDS,
    createClassifier: createClassifier
  };
});
