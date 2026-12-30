import type { Beach } from './beaches.ts';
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

const heBeaches = (named: number) => (named === 1 ? 'חוף אחד' : `-${heCount.format(named)} חופים`);
export const heFound = (named: number, beaches: number) =>
	`${heStreets(named)}${beaches > 0 ? ` ו${heBeaches(beaches)}` : ''}`;
export const enFound = (named: number, beaches: number) =>
	`${enCount.format(named)} ${named === 1 ? 'street' : 'streets'}${beaches > 0 ? ` and ${enCount.format(beaches)} ${beaches === 1 ? 'beach' : 'beaches'}` : ''}`;
const heMore = (more: number) => (more > 0 ? ` ועוד ${more}` : '');
const enMore = (more: number) => (more > 0 ? ` and ${more} more` : '');

export const he = {
	title: 'תל אביב בעל פה',
	street_name: 'שם רחוב או חוף',
	street_placeholder: 'הקלידו שם של רחוב או חוף',
	score: (km: number, percent: number, named: number, total: number) =>
		`${heDecimal.format(km)} ק״מ, ${heDecimal.format(percent)}% מהעיר, ${heCount.format(named)} מתוך ${heCount.format(total)} רחובות`,
	score_cells: (km: number, percent: number, named: number, total: number) => [
		[heDecimal.format(km), 'ק״מ'],
		[`${heDecimal.format(percent)}%`, 'מהעיר'],
		[heCount.format(named), `מתוך ${heCount.format(total)} רחובות`]
	],
	found: (more: number, km: number) => `${heMore(more)} · ${heDecimal.format(km)} ק״מ`,
	name: (street: Street) => street.he,
	beach: (beach: Beach) => `חוף ${beach.he}`,
	also_beach: ' · וגם ',
	more_beaches: heMore,
	found_beach: (more: number, named: number, total: number) =>
		`${heMore(more)} · חופים ${named}/${total}`,
	beach_apart: (more: number) => `${heMore(more)} · הרחוב עוד לא נוגע`,
	again: 'כבר מצאתם את ',
	missed: 'אין רחוב או חוף בשם הזה',
	hard_mode: 'מצב קשה',
	hard_start: 'הרחוב הראשון חופשי, ואחריו רק רחובות נוגעים',
	hard_placeholder: 'הקלידו רחוב נוגע או חוף',
	apart: 'השם נכון, אבל הרחוב עוד לא נוגע ברחובות שלכם',
	map_label: 'מפת תל אביב-יפו',
	reached: 'שכונות וחופים',
	reached_rule: 'שכונה נכנסת לרשימה כשמצאתם חצי מהרחובות שלה.',
	reached_beaches: 'חופים',
	reached_count: (named: number, total: number) => `${named} מתוך ${total}`,
	reached_streets: (named: number, total: number) => `${named} מתוך ${total} רחובות`,
	all_streets: (total: number) => `כל ${total} הרחובות נמצאו`,
	neighbourhoods_complete: (count: number) => `${count} שכונות הושלמו`,
	other_language: 'English',
	how_to_play:
		'הקלידו שם של רחוב או חוף בתל אביב-יפו, בעברית או באנגלית. כל מה שתמצאו יידלק על המפה. אין שעון ואין עונש על טעות.',
	misses_note:
		'ניחושים שלא זיהינו נשלחים אלינו כדי שנשלים שמות חסרים. אנחנו שומרים רק את הטקסט, השפה והמצב, למשך 8 ימים. נא לא להקליד פרטים אישיים.',
	how_to_play_dismiss: 'הבנתי',
	data_credit: 'נתונים: עיריית תל אביב-יפו',
	reveal: 'הצגת כל הרחובות',
	reveal_question: 'להציג את כל הרחובות?',
	reveal_body: (named: number) => `המשחק ייגמר, והתוצאה תישאר ${heStreets(named)}.`,
	reveal_yes: 'להציג ולסיים',
	start_over: 'התחלה מחדש',
	start_over_question: 'להתחיל מחדש?',
	start_over_body: 'כל הרחובות והחופים שמצאתם במצב הזה יימחקו.',
	start_over_yes: 'למחוק ולהתחיל',
	cancel: 'ביטול',
	ended: 'המשחק נגמר · בקו מקווקו: הרחובות והחופים שלא מצאתם',
	over: 'המשחק נגמר. אפשר להתחיל מחדש',
	share: 'שיתוף',
	share_text: (
		km: number,
		percent: number,
		named: number,
		url: string,
		hard = false,
		beaches = 0
	) =>
		`מצאתי ${heFound(named, beaches)} בתל אביב-יפו${hard ? ' במצב קשה' : ''}, ${heDecimal.format(km)} ק״מ (${heDecimal.format(percent)}% מהעיר). כמה אתם מכירים? ${url}`,
	share_beaches: (named: number, total: number) => `${named} מתוך ${total} חופים`,
	share_neighbourhoods: (count: number) =>
		count === 1 ? 'שכונה שלמה אחת' : `${count} שכונות שלמות`,
	share_picture: (km: number, percent: number, named: number, hard = false) => ({
		count: heCount.format(named),
		unit: `${named === 1 ? 'רחוב' : 'רחובות'}${hard ? ' במצב קשה' : ''}`,
		km: `${heDecimal.format(km)} ק״מ`,
		percent: `${heDecimal.format(percent)}% מהעיר`
	}),
	save_picture: 'שמירת התמונה',
	copy_text: 'העתקת הטקסט',
	copied: 'הטקסט הועתק',
	move: 'העברה למכשיר אחר',
	close: 'סגירה'
};

export const en: typeof he = {
	title: 'Tel Aviv by heart',
	street_name: 'Street or beach name',
	street_placeholder: 'Type a street or a beach',
	score: (km: number, percent: number, named: number, total: number) =>
		`${enDecimal.format(km)} km, ${enDecimal.format(percent)}% of the city, ${enCount.format(named)} of ${enCount.format(total)} streets`,
	score_cells: (km: number, percent: number, named: number, total: number) => [
		[enDecimal.format(km), 'km'],
		[`${enDecimal.format(percent)}%`, 'of the city'],
		[enCount.format(named), `of ${enCount.format(total)} streets`]
	],
	found: (more: number, km: number) => `${enMore(more)} · ${enDecimal.format(km)} km`,
	name: englishName,
	beach: (beach: Beach) => `${beach.en} beach`,
	also_beach: ' · and ',
	more_beaches: enMore,
	found_beach: (more: number, named: number, total: number) =>
		`${enMore(more)} · beaches ${named} of ${total}`,
	beach_apart: (more: number) => `${enMore(more)} · the street does not touch yet`,
	again: 'Already named: ',
	missed: 'No street or beach by that name',
	hard_mode: 'Hard mode',
	hard_start: 'Start anywhere, then only touching streets',
	hard_placeholder: 'Type a touching street or a beach',
	apart: 'Right name, but it does not touch your streets yet',
	map_label: 'Map of Tel Aviv-Yafo',
	reached: 'Neighbourhoods and beaches',
	reached_rule: 'A neighbourhood joins the list once you have named half its streets.',
	reached_beaches: 'Beaches',
	reached_count: (named: number, total: number) => `${named} of ${total}`,
	reached_streets: (named: number, total: number) => `${named} of ${total} streets`,
	all_streets: (total: number) => `All ${total} streets named`,
	neighbourhoods_complete: (count: number) => `${count} neighbourhoods complete`,
	other_language: 'עברית',
	how_to_play:
		'Type any street or beach in Tel Aviv-Yafo, in Hebrew or English. Everything you name lights up on the map. No clock, no penalty for a wrong guess.',
	misses_note:
		"Guesses we don't recognise are sent to us, to help us add missing names. We keep only the text, the language and the mode, for 8 days. Please don't type personal details.",
	how_to_play_dismiss: 'Got it',
	data_credit: 'Data: Tel Aviv-Yafo Municipality',
	reveal: 'Show all streets',
	reveal_question: 'Show all streets?',
	reveal_body: (named: number) =>
		`This ends your game at ${enCount.format(named)} ${named === 1 ? 'street' : 'streets'}.`,
	reveal_yes: 'Show and end',
	start_over: 'Start over',
	start_over_question: 'Start over?',
	start_over_body: 'Every street and beach you named in this mode will be cleared.',
	start_over_yes: 'Clear and start',
	cancel: 'Cancel',
	ended: 'Game over · Dashed lines are the streets and beaches you missed',
	over: 'The game is over. You can start over',
	share: 'Share',
	share_text: (
		km: number,
		percent: number,
		named: number,
		url: string,
		hard = false,
		beaches = 0
	) =>
		`I named ${enFound(named, beaches)} in Tel Aviv-Yafo${hard ? ' in hard mode' : ''}, ${enDecimal.format(km)} km (${enDecimal.format(percent)}% of the city). How many do you know? ${url}`,
	share_beaches: (named: number, total: number) => `${named} of ${total} beaches`,
	share_neighbourhoods: (count: number) =>
		`${count} whole ${count === 1 ? 'neighbourhood' : 'neighbourhoods'}`,
	share_picture: (km: number, percent: number, named: number, hard = false) => ({
		count: enCount.format(named),
		unit: `${named === 1 ? 'street' : 'streets'}${hard ? ' in hard mode' : ''}`,
		km: `${enDecimal.format(km)} km`,
		percent: `${enDecimal.format(percent)}% of the city`
	}),
	save_picture: 'Save picture',
	copy_text: 'Copy text',
	copied: 'Text copied',
	move: 'Move to another device',
	close: 'Close'
};
