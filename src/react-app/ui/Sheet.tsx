import { useEffect, useRef, type ReactNode, type SyntheticEvent } from "react";
import { Close } from "./Icons";

type Props = { open: boolean; onClose: () => void; label: string; children: ReactNode; className?: string };

// スマホは下から出るシート、PC は真ん中のダイアログ。外を押すか Esc で閉じる
const Sheet = ({ open, onClose, label, children, className = "" }: Props) => {
	const dialog = useRef<HTMLDialogElement>(null);

	useEffect(() => {
		const d = dialog.current;
		if (!d) return;
		if (open && !d.open) d.showModal();
		if (!open && d.open) d.close();
	}, [open]);

	if (!open) return null;
	// シートの上に重ねたシートを閉じたとき、その知らせで下のシートまで閉じない
	const closeSelf = (e: SyntheticEvent) => {
		if (e.target === e.currentTarget) onClose();
	};
	return (
		<dialog
			ref={dialog}
			className={`sheet ${className}`}
			aria-label={label}
			onClose={closeSelf}
			onCancel={closeSelf}
			// 外（dialog の余白）を押したら閉じる
			onClick={closeSelf}
		>
			<div className="sheet-body">
				<div className="sheet-grip sp-only" aria-hidden="true" />
				<button type="button" className="icon-btn sheet-close desk-only" aria-label="閉じる" onClick={onClose}>
					<Close />
				</button>
				{children}
			</div>
		</dialog>
	);
};

export default Sheet;
