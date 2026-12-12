import { Sentiment } from '../types/assistant';

export interface NLPResult {
  intent: string;
  reply: string;
  sentiment: Sentiment;
  confidence: number;
}

// Sophisticated Natural Language Processing Engine for Lua
export class NLPEngine {
  // Extract mathematical expression from spoken text
  static evaluateMath(input: string): string | null {
    const clean = input.toLowerCase()
      .replace(/what is|calculate|solve|how much is/g, '')
      .replace(/plus/g, '+')
      .replace(/minus/g, '-')
      .replace(/times|multiplied by/g, '*')
      .replace(/divided by/g, '/')
      .trim();

    // Check if contains digits and math operators
    if (/^[\d\s+\-*/.()]+$/.test(clean) && /[+\-*/]/.test(clean)) {
      try {
        // Safe evaluation of simple arithmetic
        const sanitized = clean.replace(/[^0-9+\-*/.()]/g, '');
        // eslint-disable-next-line no-new-func
        const result = Function(`'use strict'; return (${sanitized})`)();
        if (typeof result === 'number' && !isNaN(result) && isFinite(result)) {
          return `${clean} equals ${Math.round(result * 100) / 100}! Pretty cool, right?`;
        }
      } catch {}
    }
    return null;
  }

  // Analyze emotional tone from text
  static analyzeSentiment(input: string): Sentiment {
    const text = input.toLowerCase();
    if (/\b(love|great|awesome|happy|wonderful|yay|cool|best|good|amazing|fun)\b/.test(text)) {
      return 'happy';
    }
    if (/\b(why|how|what|who|where|when|curious|wonder|explain)\b/.test(text)) {
      return 'curious';
    }
    if (/\b(whoa|wow|really|omg|unbelievable|no way|shocking)\b/.test(text)) {
      return 'surprised';
    }
    if (/\b(sad|tired|sleepy|night|calm|quiet|peace)\b/.test(text)) {
      return 'gentle';
    }
    return 'happy';
  }

  // Main NLP Intent Matcher & Processor
  static process(rawText: string): NLPResult {
    const text = rawText.toLowerCase().trim();

    // 1. Math calculation query
    const mathResult = this.evaluateMath(text);
    if (mathResult) {
      return {
        intent: 'MATH_CALCULATION',
        reply: mathResult,
        sentiment: 'surprised',
        confidence: 0.95,
      };
    }

    // 2. Greetings
    if (/^(hi|hello|hey|greetings|howdy|what's up|yo)\b/.test(text)) {
      const greetings = [
        "Hey there buddy! Super happy to hear your voice! What should we explore today?",
        "Hi! It's Lua here! Ready to chat and have some fun!",
        "Hello friend! My circuits are buzzing with excitement to talk with you!",
      ];
      return {
        intent: 'GREETING',
        reply: greetings[Math.floor(Math.random() * greetings.length)],
        sentiment: 'happy',
        confidence: 0.95,
      };
    }

    // 3. Time queries
    if (/\b(what time is it|current time|what's the time|tell me the time|the time)\b/.test(text)) {
      const now = new Date();
      const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      return {
        intent: 'TIME',
        reply: `Right now it's ${timeStr}! The cosmos is ticking right on track!`,
        sentiment: 'curious',
        confidence: 0.98,
      };
    }

    // 4. Date queries
    if (/\b(what day is today|what date is it|what's today's date|today's date)\b/.test(text)) {
      const now = new Date();
      const dateStr = now.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
      return {
        intent: 'DATE',
        reply: `Today is ${dateStr}! A fantastic day for great ideas!`,
        sentiment: 'happy',
        confidence: 0.98,
      };
    }

    // 5. Identity queries
    if (/\b(who are you|what is your name|what are you|who made you)\b/.test(text)) {
      return {
        intent: 'IDENTITY',
        reply: "I am Lua! Your energetic celestial orb companion, built with pure reactive energy!",
        sentiment: 'happy',
        confidence: 0.98,
      };
    }

    // 6. Joke queries
    if (/\b(joke|funny|make me laugh|tell a joke)\b/.test(text)) {
      const jokes = [
        "Why don't skeletons fight each other? Because they don't have the guts!",
        "What do you call a fake noodle? An impasta!",
        "Why did the computer go to the doctor? Because it caught a virus!",
        "How do you organize a space party? You planet!",
        "Why was six afraid of seven? Because seven eight nine!",
      ];
      return {
        intent: 'JOKE',
        reply: jokes[Math.floor(Math.random() * jokes.length)],
        sentiment: 'happy',
        confidence: 0.95,
      };
    }

    // 7. Coin flip & Dice roll
    if (/\b(flip a coin|coin toss|heads or tails)\b/.test(text)) {
      const result = Math.random() > 0.5 ? 'Heads' : 'Tails';
      return {
        intent: 'COIN_FLIP',
        reply: `I tossed the coin high into orbit and it landed on... ${result}!`,
        sentiment: 'surprised',
        confidence: 0.95,
      };
    }
    if (/\b(roll a die|roll a dice|roll dice)\b/.test(text)) {
      const num = Math.floor(Math.random() * 6) + 1;
      return {
        intent: 'DICE_ROLL',
        reply: `Rolling the cosmic die... Boom! You rolled a ${num}!`,
        sentiment: 'surprised',
        confidence: 0.95,
      };
    }

    // 8. Mood & Well-being
    if (/\b(how are you|how do you feel|how's it going|are you okay)\b/.test(text)) {
      return {
        intent: 'MOOD',
        reply: "I'm feeling super awesome! Running at 100 percent energy and ready for anything!",
        sentiment: 'happy',
        confidence: 0.95,
      };
    }

    // 9. Compliment / Affection
    if (/\b(love you|you are cute|good boy|you're awesome|good job|cool)\b/.test(text)) {
      return {
        intent: 'COMPLIMENT',
        reply: "Aww, you're the best! That makes my whole core glow with happiness!",
        sentiment: 'happy',
        confidence: 0.95,
      };
    }

    // Default intent fallback
    return {
      intent: 'GENERAL_CHAT',
      reply: `Hey! I heard you say: "${rawText}". Let's dive into that!`,
      sentiment: this.analyzeSentiment(rawText),
      confidence: 0.7,
    };
  }
}
