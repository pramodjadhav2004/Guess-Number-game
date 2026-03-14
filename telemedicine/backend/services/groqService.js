const axios = require('axios');

const GROQ_API_URL = 'https://api.groq.com/openai/v1/chat/completions';
const GROQ_MODEL = 'llama3-8b-8192';

/**
 * Analyze patient symptoms using Groq AI and return triage information.
 *
 * @param {Object} params
 * @param {number} params.age
 * @param {string} params.symptoms
 * @param {string} params.visitType - 'checkup' | 'follow-up'
 * @param {number} params.previousVisits
 * @returns {Promise<{emergencyLevel: number, doctorSpecialization: string, isCriticalOperationToday: boolean, rawResponse: string}>}
 */
const analyzeSymptoms = async ({ age, symptoms, visitType, previousVisits }) => {
  const apiKey = process.env.GROQ_API_KEY;

  if (!apiKey) {
    console.warn('[GroqService] GROQ_API_KEY not set, using fallback triage.');
    return fallbackTriage(symptoms);
  }

  const systemPrompt = `You are a medical triage AI assistant. Analyze the patient's symptoms and return ONLY a valid JSON object with no additional text, markdown, or explanation.

The JSON must have exactly these fields:
- emergencyLevel: integer from 1 to 5 (1 = routine, 5 = life-threatening emergency)
- doctorSpecialization: string (e.g., "General Practitioner", "Cardiologist", "Neurologist", "Orthopedist", "Dermatologist", "Psychiatrist", "Pediatrician", "Gynecologist", "Gastroenterologist", "Pulmonologist", "Endocrinologist", "Ophthalmologist", "ENT Specialist")
- isCriticalOperationToday: boolean (true if patient needs urgent surgical or critical procedure today)

Guidelines for emergencyLevel:
1 = Routine checkup, minor non-urgent symptoms
2 = Mild symptoms, should be seen within a day
3 = Moderate symptoms, should be seen within hours
4 = Severe symptoms, needs immediate attention
5 = Life-threatening, needs emergency care immediately`;

  const userMessage = `Patient details:
- Age: ${age} years
- Visit type: ${visitType}
- Previous visits: ${previousVisits}
- Symptoms: ${symptoms}

Return the JSON triage assessment.`;

  try {
    const response = await axios.post(
      GROQ_API_URL,
      {
        model: GROQ_MODEL,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userMessage },
        ],
        temperature: 0.2,
        max_tokens: 256,
      },
      {
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        timeout: 15000,
      }
    );

    const rawContent = response.data.choices[0]?.message?.content || '';
    return parseGroqResponse(rawContent);
  } catch (err) {
    console.error('[GroqService] API call failed:', err.message);
    return fallbackTriage(symptoms);
  }
};

/**
 * Parse the raw string response from Groq into a structured triage object.
 */
const parseGroqResponse = (rawContent) => {
  try {
    // Strip markdown code fences if present
    const cleaned = rawContent
      .replace(/```json/gi, '')
      .replace(/```/g, '')
      .trim();

    // Extract JSON substring
    const jsonStart = cleaned.indexOf('{');
    const jsonEnd = cleaned.lastIndexOf('}');
    if (jsonStart === -1 || jsonEnd === -1) throw new Error('No JSON object found in response');

    const jsonStr = cleaned.substring(jsonStart, jsonEnd + 1);
    const parsed = JSON.parse(jsonStr);

    return {
      emergencyLevel: clamp(parseInt(parsed.emergencyLevel, 10) || 2, 1, 5),
      doctorSpecialization: parsed.doctorSpecialization || 'General Practitioner',
      isCriticalOperationToday: Boolean(parsed.isCriticalOperationToday),
      rawResponse: rawContent,
    };
  } catch (err) {
    console.error('[GroqService] Failed to parse Groq response:', err.message);
    return fallbackTriage('');
  }
};

/**
 * Fallback triage when AI service is unavailable.
 * Applies simple keyword-based heuristics.
 */
const fallbackTriage = (symptoms = '') => {
  const lower = symptoms.toLowerCase();
  let emergencyLevel = 2;

  const criticalKeywords = ['chest pain', 'heart attack', 'stroke', 'unconscious', 'difficulty breathing', 'severe bleeding', 'seizure'];
  const highKeywords = ['severe pain', 'high fever', 'vomiting blood', 'broken bone', 'head injury'];
  const moderateKeywords = ['fever', 'persistent cough', 'abdominal pain', 'dizziness', 'rash'];

  if (criticalKeywords.some((kw) => lower.includes(kw))) {
    emergencyLevel = 5;
  } else if (highKeywords.some((kw) => lower.includes(kw))) {
    emergencyLevel = 4;
  } else if (moderateKeywords.some((kw) => lower.includes(kw))) {
    emergencyLevel = 3;
  }

  const isCritical = emergencyLevel >= 4;

  return {
    emergencyLevel,
    doctorSpecialization: 'General Practitioner',
    isCriticalOperationToday: isCritical,
    rawResponse: 'fallback-triage',
  };
};

const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

module.exports = { analyzeSymptoms };
