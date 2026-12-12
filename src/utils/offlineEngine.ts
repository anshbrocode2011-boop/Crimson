import { Sentiment, UserProfile } from '../types/assistant';

interface OfflineCommandResult {
  reply: string;
  sentiment: Sentiment;
  hapticType?: 'happy' | 'surprise' | 'listening' | 'tap';
}

const COSMIC_JOKES = [
  "Why did the star go to school? To get a little brighter!",
  "How does the moon cut its hair? Eclipse it!",
  "Why don't photons ever pack suitcases? Because they're traveling light!",
  "What is an astronaut's favorite key on the keyboard? The space bar!",
  "Why did Lua spin around the planet? Just wanted to keep you in orbit!",
];

export function handleOfflineCommand(rawQuery: string, profile: UserProfile): OfflineCommandResult | null {
  const query = rawQuery.toLowerCase().trim();

  // 1. Time
  if (query.includes('time') || query.includes('clock') || query === "what time is it") {
    const now = new Date();
    const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const userGreeting = profile.preferredTitle ? `, ${profile.preferredTitle}` : (profile.name ? `, ${profile.name}` : '');
    return {
      reply: `It is currently ${timeStr}${userGreeting}. The celestial stars are aligned on schedule!`,
      sentiment: 'curious',
      hapticType: 'tap',
    };
  }

  // 2. Date / Day
  if (query.includes('date') || query.includes('day is today') || query.includes("what's today") || query.includes('today')) {
    const now = new Date();
    const dateStr = now.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
    return {
      reply: `Today is ${dateStr}. A wonderful day to shine!`,
      sentiment: 'happy',
      hapticType: 'happy',
    };
  }

  // 3. Identity / Name
  if (query.includes('who are you') || query.includes('your name') || query.includes('what are you')) {
    return {
      reply: "I am Lua! Your celestial orb companion, glowing with curiosity and ready whenever you speak.",
      sentiment: 'happy',
      hapticType: 'happy',
    };
  }

  // 4. Personalized user profile recall
  if (query.includes('who am i') || query.includes('my name') || query.includes('what is my name') || query.includes('do you know me')) {
    if (profile.name) {
      const title = profile.preferredTitle ? ` (${profile.preferredTitle})` : '';
      const interests = profile.interests && profile.interests.length > 0 ? ` I remember you love ${profile.interests.join(', ')}.` : '';
      return {
        reply: `You are ${profile.name}${title}!${interests} It's an honor to resonate alongside you.`,
        sentiment: 'gentle',
        hapticType: 'happy',
      };
    } else {
      return {
        reply: "You haven't set your name in my encrypted profile yet! Open Settings above to introduce yourself.",
        sentiment: 'curious',
        hapticType: 'tap',
      };
    }
  }

  // 5. Interests recall
  if (query.includes('interests') || query.includes('what do i like') || query.includes('my hobbies')) {
    if (profile.interests && profile.interests.length > 0) {
      return {
        reply: `According to your secure profile, your favorite topics are: ${profile.interests.join(', ')}.`,
        sentiment: 'happy',
        hapticType: 'happy',
      };
    }
    return {
      reply: "You haven't shared your interests yet! You can add them anytime in your encrypted profile settings.",
      sentiment: 'curious',
    };
  }

  // 6. Joke / Humor
  if (query.includes('joke') || query.includes('funny') || query.includes('make me laugh')) {
    const joke = COSMIC_JOKES[Math.floor(Math.random() * COSMIC_JOKES.length)];
    return {
      reply: joke,
      sentiment: 'happy',
      hapticType: 'happy',
    };
  }

  // 7. Coin flip / Dice roll
  if (query.includes('flip a coin') || query.includes('coin toss')) {
    const result = Math.random() > 0.5 ? 'Heads' : 'Tails';
    return {
      reply: `Flipping the celestial coin... It landed on: ${result}!`,
      sentiment: 'surprised',
      hapticType: 'surprise',
    };
  }
  if (query.includes('roll a die') || query.includes('roll a dice') || query.includes('roll dice')) {
    const roll = Math.floor(Math.random() * 6) + 1;
    return {
      reply: `Rolling the cosmic die... You got a ${roll}!`,
      sentiment: 'surprised',
      hapticType: 'surprise',
    };
  }

  // 8. How are you / Mood
  if (query.includes('how are you') || query.includes('how do you feel') || query.includes('are you ok')) {
    return {
      reply: "My neon cores are humming with vibrant energy! Glowing brighter because you're here.",
      sentiment: 'happy',
      hapticType: 'happy',
    };
  }

  // 9. Compliment / Affection
  if (query.includes('love you') || query.includes('cute') || query.includes('good orb') || query.includes('good job')) {
    return {
      reply: "Aww, thank you! That warms my core circuits more than a supernova!",
      sentiment: 'happy',
      hapticType: 'happy',
    };
  }

  // Default fallback offline response
  return {
    reply: `I heard you say: "${rawQuery}". While offline, I can tell time, dates, jokes, flip coins, or recall your encrypted profile!`,
    sentiment: 'curious',
    hapticType: 'tap',
  };
}

/**
 * Text-to-Speech using browser SpeechSynthesis API with cute voice tuning.
 */
export function speakWithBrowserTTS(
  text: string,
  onStart?: () => void,
  onEnd?: () => void,
  speechPitch = 1.25,
  speechRate = 1.05
): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    if (onStart) onStart();
    setTimeout(() => {
      if (onEnd) onEnd();
    }, 1500);
    return;
  }

  window.speechSynthesis.cancel();

  const utterance = new SpeechSynthesisUtterance(text);
  utterance.pitch = speechPitch;
  utterance.rate = speechRate;

  // Prefer natural English voices if available
  const voices = window.speechSynthesis.getVoices();
  const femaleVoice = voices.find(
    (v) =>
      (v.name.includes('Samantha') ||
        v.name.includes('Victoria') ||
        v.name.includes('Google UK English Female') ||
        v.name.includes('Google US English') ||
        v.name.includes('Zira') ||
        v.name.includes('Natural')) &&
      v.lang.startsWith('en')
  ) || voices.find((v) => v.lang.startsWith('en'));

  if (femaleVoice) {
    utterance.voice = femaleVoice;
  }

  if (onStart) {
    utterance.onstart = () => onStart();
  }
  if (onEnd) {
    utterance.onend = () => onEnd();
    utterance.onerror = () => onEnd();
  }

  window.speechSynthesis.speak(utterance);
}
