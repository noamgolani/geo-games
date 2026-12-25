import { englishName } from './english.ts';
import type { Street } from './streets.ts';

const rounding = {
	maximumFractionDigits: 1,
	maximumSignificantDigits: 1,
	roundingPriority: 'morePrecision',
	roundingMode: 'trunc'
} as const;

const heDecimal = new Intl.NumberFormat('he', rounding);
const enDecimal = new Intl.NumberFormat('en', rounding);
const heCount = new Intl.NumberFormat('he');
const enCount = new Intl.NumberFormat('en');
const heStreets = (named: number) => (named === 1 ? 'רחוב אחד' : `${heCount.format(named)} רחובות`);

export const he = {
	title: 'תל אביב בעל פה',
	street_name: 'שם רחוב',
	street_placeholder: 'הקלידו שם של רחוב',
	score: (km: number, percent: number, named: number, total: number) =>
		`${heDecimal.format(km)} ק״מ, ${heDecimal.format(percent)}% מהעיר, ${heCount.format(named)} מתוך ${heCount.format(total)} רחובות`,
	score_cells: (km: number, percent: number, named: number, total: number) => [
		[heDecimal.format(km), 'ק״מ'],
		[`${heDecimal.format(percent)}%`, 'מהעיר'],
		[heCount.format(named), `מתוך ${heCount.format(total)} רחובות`]
	],
	found: (more: number, km: number) =>
		`${more > 0 ? ` ועוד ${more}` : ''} · ${heDecimal.format(km)} ק״מ`,
	name: (street: Street) => street.he,
	again: 'כבר מצאתם את ',
	missed: 'אין רחוב בשם הזה',
	hard_mode: 'מצב קשה',
	hard_start: 'הרחוב הראשון חופשי, ואחריו רק רחובות נוגעים',
	hard_placeholder: 'הקלידו רחוב שנוגע ברחובות שלכם',
	apart: 'השם נכון, אבל הרחוב עוד לא נוגע ברחובות שלכם',
	map_label: 'מפת תל אביב-יפו',
	other_language: 'English',
	how_to_play:
		'הקלידו שם של רחוב בתל אביב-יפו, בעברית או באנגלית. כל רחוב שתמצאו יידלק על המפה. אין שעון ואין עונש על טעות.',
	how_to_play_dismiss: 'הבנתי',
	data_credit: 'נתונים: עיריית תל אביב-יפו',
	reveal: 'הצגת כל הרחובות',
	reveal_question: 'להציג את כל הרחובות?',
	reveal_body: (named: number) => `המשחק ייגמר, והתוצאה תישאר ${heStreets(named)}.`,
	reveal_yes: 'להציג ולסיים',
	start_over: 'התחלה מחדש',
	start_over_question: 'להתחיל מחדש?',
	start_over_body: 'כל הרחובות שמצאתם במצב הזה יימחקו.',
	start_over_yes: 'למחוק ולהתחיל',
	cancel: 'ביטול',
	ended: 'המשחק נגמר · בקו מקווקו: הרחובות שלא מצאתם',
	over: 'המשחק נגמר. אפשר להתחיל מחדש',
	share: 'שיתוף',
	share_text: (km: number, percent: number, named: number, url: string, hard = false) =>
		`מצאתי ${heStreets(named)} בתל אביב-יפו${hard ? ' במצב קשה' : ''}, ${heDecimal.format(km)} ק״מ (${heDecimal.format(percent)}% מהעיר). כמה אתם מכירים? ${url}`,
	share_picture: (km: number, percent: number, named: number, hard = false) => ({
		count: heCount.format(named),
		unit: `${named === 1 ? 'רחוב' : 'רחובות'}${hard ? ' במצב קשה' : ''}`,
		km: `${heDecimal.format(km)} ק״מ`,
		percent: `${heDecimal.format(percent)}% מהעיר`
	}),
	save_picture: 'שמירת התמונה',
	copy_text: 'העתקת הטקסט',
	copied: 'הטקסט הועתק',
	close: 'סגירה'
};

export const en: typeof he = {
	title: 'Tel Aviv by heart',
	street_name: 'Street name',
	street_placeholder: 'Type a street name',
	score: (km: number, percent: number, named: number, total: number) =>
		`${enDecimal.format(km)} km, ${enDecimal.format(percent)}% of the city, ${enCount.format(named)} of ${enCount.format(total)} streets`,
	score_cells: (km: number, percent: number, named: number, total: number) => [
		[enDecimal.format(km), 'km'],
		[`${enDecimal.format(percent)}%`, 'of the city'],
		[enCount.format(named), `of ${enCount.format(total)} streets`]
	],
	found: (more: number, km: number) =>
		`${more > 0 ? ` and ${more} more` : ''} · ${enDecimal.format(km)} km`,
	name: englishName,
	again: 'Already named: ',
	missed: 'No street by that name',
	hard_mode: 'Hard mode',
	hard_start: 'Start anywhere, then only touching streets',
	hard_placeholder: 'Type a street that touches yours',
	apart: 'Right name, but it does not touch your streets yet',
	map_label: 'Map of Tel Aviv-Yafo',
	other_language: 'עברית',
	how_to_play:
		'Type any street in Tel Aviv-Yafo, in Hebrew or English. Every street you name lights up on the map. No clock, no penalty for a wrong guess.',
	how_to_play_dismiss: 'Got it',
	data_credit: 'Data: Tel Aviv-Yafo Municipality',
	reveal: 'Show all streets',
	reveal_question: 'Show all streets?',
	reveal_body: (named: number) =>
		`This ends your game at ${enCount.format(named)} ${named === 1 ? 'street' : 'streets'}.`,
	reveal_yes: 'Show and end',
	start_over: 'Start over',
	start_over_question: 'Start over?',
	start_over_body: 'Every street you named in this mode will be cleared.',
	start_over_yes: 'Clear and start',
	cancel: 'Cancel',
	ended: 'Game over · Dashed lines are the streets you missed',
	over: 'The game is over. You can start over',
	share: 'Share',
	share_text: (km: number, percent: number, named: number, url: string, hard = false) =>
		`I named ${enCount.format(named)} ${named === 1 ? 'street' : 'streets'} in Tel Aviv-Yafo${hard ? ' in hard mode' : ''}, ${enDecimal.format(km)} km (${enDecimal.format(percent)}% of the city). How many do you know? ${url}`,
	share_picture: (km: number, percent: number, named: number, hard = false) => ({
		count: enCount.format(named),
		unit: `${named === 1 ? 'street' : 'streets'}${hard ? ' in hard mode' : ''}`,
		km: `${enDecimal.format(km)} km`,
		percent: `${enDecimal.format(percent)}% of the city`
	}),
	save_picture: 'Save picture',
	copy_text: 'Copy text',
	copied: 'Text copied',
	close: 'Close'
};
