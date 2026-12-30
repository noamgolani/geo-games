export const places = [
	{
		title: 'Kikar Bergner, a small roundabout',
		street: 'ברגנר יוסל',
		status: ' 1 מתוך ',
		pan: false,
		picture: 'kikar-bergner.png'
	},
	{
		title: 'Chel HaShiryon, cut at the city edge',
		street: 'חיל השריון',
		status: ' 1 מתוך ',
		pan: false,
		picture: 'chel-hashiryon.png'
	},
	{
		title: 'the marina without its hairline piers',
		street: 'נמיר- אתרים',
		status: ' 1 מתוך ',
		pan: true,
		picture: 'marina.png'
	},
	{
		title: 'Ibn Gabirol over the Yarkon, with no second line beside it',
		street: 'חריפאי זהרירה',
		status: ' 1 מתוך ',
		pan: false,
		picture: 'bar-yehuda.png'
	},
	{
		title: 'Kfar Shalem without its letter lanes',
		street: '4856',
		status: ' 1 מתוך ',
		pan: false,
		picture: 'kfar-shalem.png'
	},
	{
		title: 'Kossovsky over the Ayalon, without the bridge strokes beside it',
		street: 'קוסובסקי',
		status: ' 1 מתוך ',
		pan: false,
		picture: 'kossovsky.png'
	},
	{
		title: 'the Uri Zvi Greenberg loop, its bends rounded',
		street: 'אורי צבי גרינברג',
		status: ' 1 מתוך ',
		pan: false,
		picture: 'greenberg.png'
	},
	{
		title: 'Ibn Gabirol, a long street that must not bow',
		street: 'אבן גבירול',
		status: ' 1 מתוך ',
		pan: false,
		picture: 'ibn-gabirol.png'
	},
	{
		title: 'the Shalom Tower label beside Herzl and Ahad HaAm, which stay unbroken',
		street: 'הרצל,אחד העם',
		status: ' 2 מתוך ',
		pan: false,
		picture: 'shalom-tower-label.png'
	},
	{
		title: 'the clock tower label beside Raziel, which stays unbroken',
		street: 'רזיאל דוד',
		status: ' 1 מתוך ',
		pan: false,
		picture: 'clock-tower-label.png'
	},
	{
		title: 'the mouth of the Yarkon',
		street: 'רוטלוי דוד',
		status: ' 1 מתוך ',
		pan: false,
		picture: 'yarkon-mouth.png'
	},
	{
		title: 'the Yarkon beside Bavli',
		street: 'בבלי',
		status: ' 1 מתוך ',
		pan: false,
		picture: 'yarkon-bavli.png'
	},
	{
		title: 'Yarkon Park on both banks of the river',
		street: "אורבוך ג'ניה",
		status: ' 1 מתוך ',
		pan: true,
		picture: 'yarkon-park.png'
	}
];

export type LabelView = {
	street: string;
	center: [number, number];
	zoom: number;
	picture: string;
};

export const labels: LabelView[] = [
	{
		street: 'גולומב',
		center: [34.78298, 32.050732],
		zoom: 14,
		picture: 'label-golomb-zoom-14.png'
	},
	{
		street: 'המרד',
		center: [34.763664, 32.063481],
		zoom: 16,
		picture: 'label-hamered-zoom-16.png'
	},
	{
		street: 'נמיר מרדכי,המדינה,דפנה,הא באייר',
		center: [34.7919, 32.084848],
		zoom: 15,
		picture: 'labels-kikar-hamedina-zoom-15.png'
	}
];

export const northLabels: LabelView = {
	street: 'עמרי,צה"ל,יפעת,הברזל',
	center: [34.825056, 32.114257],
	zoom: 14,
	picture: 'labels-north-zoom-14.png'
};

const opensWith = (saved: Record<string, string>) => ({
	cookies: [],
	origins: [
		{
			origin: 'http://localhost:4173',
			localStorage: Object.entries(saved).map(([name, value]) => ({ name, value }))
		}
	]
});

export const noteDismissed = opensWith({ note: 'dismissed' });

export const northNamed = opensWith({
	note: 'dismissed',
	'geo-games:progress': JSON.stringify({ named: [854, 842, 994, 902] })
});
