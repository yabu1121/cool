export const whenText = (iso: string) => {
	const d = new Date(iso);
	return `${d.getMonth() + 1}月${d.getDate()}日 ${d.getHours()}時ごろ`;
};
