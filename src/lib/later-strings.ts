import { en as firstEn, enCount, enDecimal, he as firstHe, heCount, heDecimal } from './strings.ts';

const heStreets = (named: number) => (named === 1 ? 'רחוב אחד' : `${heCount.format(named)} רחובות`);

const heBeaches = (named: number) =>
	named === 1 ? 'מקום אחד בחוף' : `-${heCount.format(named)} מקומות בחוף`;
export const heFound = (named: number, beaches: number) =>
	`${heStreets(named)}${beaches > 0 ? ` ו${heBeaches(beaches)}` : ''}`;
export const enFound = (named: number, beaches: number) =>
	`${enCount.format(named)} ${named === 1 ? 'street' : 'streets'}${beaches > 0 ? ` and ${enCount.format(beaches)} shore ${beaches === 1 ? 'place' : 'places'}` : ''}`;

export const he = {
	title: firstHe.title,
	share_text: (
		km: number,
		percent: number,
		named: number,
		url: string,
		hard = false,
		beaches = 0
	) =>
		`מצאתי ${heFound(named, beaches)} בתל אביב-יפו${hard ? ' במצב קשה' : ''}, ${heDecimal.format(km)} ק״מ (${heDecimal.format(percent)}% מהעיר). כמה אתם מכירים? ${url}`,
	share_beaches: (named: number, total: number) => `קו החוף: ${named} מתוך ${total}`,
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
	close: 'סגירה',
	reached_with_gardens: 'שכונות, גנים וקו החוף',
	reached_rule:
		'שכונה נכנסת לרשימה כשמצאתם חצי מהרחובות שלה. רחובות שהם רק מספר, כמו 355, לא נדרשים להשלמה.',
	reached_count: (named: number, total: number) => `${named} מתוך ${total}`,
	shore_count: (named: number, total: number) => `${named} מתוך ${total} מקומות`
};

export const en: typeof he = {
	title: firstEn.title,
	share_text: (
		km: number,
		percent: number,
		named: number,
		url: string,
		hard = false,
		beaches = 0
	) =>
		`I named ${enFound(named, beaches)} in Tel Aviv-Yafo${hard ? ' in hard mode' : ''}, ${enDecimal.format(km)} km (${enDecimal.format(percent)}% of the city). How many do you know? ${url}`,
	share_beaches: (named: number, total: number) => `Shore: ${named} of ${total}`,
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
	close: 'Close',
	reached_with_gardens: 'Neighbourhoods, gardens and shore',
	reached_rule:
		'A neighbourhood joins the list once you have named half its streets. Streets that only have a number, like 355, are not needed to complete a neighbourhood.',
	reached_count: (named: number, total: number) => `${named} of ${total}`,
	shore_count: (named: number, total: number) => `${named} of ${total} places`
};
