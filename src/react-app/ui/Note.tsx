import { Quote } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import Sheet from "./Sheet";

// 切り抜きの一言。2行に収まらないときだけ「続き」を出し、押すと全文を開く
const Note = ({ body }: { body: string }) => {
	const text = useRef<HTMLParagraphElement>(null);
	const [cut, setCut] = useState(false);
	const [open, setOpen] = useState(false);

	useEffect(() => {
		const el = text.current;
		if (!el) return;
		const seen = new ResizeObserver(() => setCut(el.scrollHeight > el.clientHeight + 1));
		seen.observe(el);
		return () => seen.disconnect();
	}, [body]);

	return (
		<>
			<div className="fd-note">
				<Quote size={16} aria-hidden="true" />
				<p ref={text} className="slide-body">
					{body}
				</p>
				{cut && (
					<button type="button" className="fd-note-more" aria-label="一言の続きを読む" aria-haspopup="dialog" onClick={() => setOpen(true)}>
						続き
					</button>
				)}
			</div>
			{open && (
				<Sheet open onClose={() => setOpen(false)} label="一言" className="note-sheet">
					<h2 className="send-title">一言</h2>
					<p className="note-full">{body}</p>
				</Sheet>
			)}
		</>
	);
};

export default Note;
