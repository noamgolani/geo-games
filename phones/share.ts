import { writeFileSync } from 'node:fs';
import { he } from '../src/lib/strings.ts';
import { pictures, publish, until, type Phone } from './phone.ts';
import { shareFaults, type Shared } from './verdict.ts';

declare global {
	var sharePicture: { type: string; address: string; offered: boolean } | undefined;
	var shareProblem: string | undefined;
}

const watchPictures = () => {
	const addressOf = URL.createObjectURL.bind(URL);
	URL.createObjectURL = (made) => {
		if (made instanceof File) {
			const reader = new FileReader();
			reader.addEventListener('load', () => {
				globalThis.sharePicture = {
					type: made.type,
					address: String(reader.result),
					offered: 'canShare' in navigator && navigator.canShare({ files: [made] })
				};
			});
			reader.readAsDataURL(made);
		}
		return addressOf(made);
	};
	addEventListener('unhandledrejection', ({ reason }) => {
		globalThis.shareProblem = String(reason);
	});
};

const line = () => document.querySelector<HTMLElement>('.strip p')?.innerText.trim();

const made = () => {
	const shown = document.querySelector<HTMLImageElement>('dialog[open] img');
	const picture = globalThis.sharePicture;
	const problem = globalThis.shareProblem;
	if (!problem && !(picture && shown?.complete)) return null;
	return { problem, picture, shownWidth: shown?.naturalWidth ?? 0 };
};

export const measured = (type: string, png: Buffer): Shared => ({
	type,
	bytes: png.length,
	signed: png.subarray(1, 4).toString('latin1') === 'PNG',
	width: png.length < 24 ? 0 : png.readUInt32BE(16),
	height: png.length < 24 ? 0 : png.readUInt32BE(20)
});

export const share = async (phone: Phone) => {
	const picture = pictures(phone, 'share');
	try {
		await phone.run(watchPictures);
		const before = await phone.run(line);
		await phone.tapButton(he.share);
		const result = await until('the share picture is in its dialog', () => phone.run(made));
		if (!result.picture) throw new Error(`The share picture failed: ${result.problem}`);
		await picture('dialog');
		const { type, address, offered } = result.picture;
		const png = Buffer.from(address.slice(address.indexOf(',') + 1), 'base64');
		writeFileSync(`phones/results/${phone.name}-share-picture.png`, png);
		const file = measured(type, png);
		const after = await phone.run(line);
		return publish(phone, 'share', {
			about: phone.about,
			faults: [
				...shareFaults(file),
				...(result.shownWidth === 0 ? ['the dialog shows no picture'] : []),
				...(result.problem ? [`the page reports "${result.problem}"`] : []),
				...(after === before ? [] : [`the line under the text box changed to "${after}"`])
			],
			file,
			shownWidth: result.shownWidth,
			shareSheetOffered: offered
		});
	} catch (error) {
		await picture('failed').catch(console.error);
		throw error;
	}
};
