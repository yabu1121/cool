import type { Moment, Song } from "../api";
import SendPanel from "./SendPanel";
import Sheet from "./Sheet";

type Props = { moment: Moment; song: Song; onClose: () => void };

// 「友だちに送る」（開いている間だけ置く）
const SendSheet = ({ moment, song, onClose }: Props) => (
	<Sheet open onClose={onClose} label="友だちに送る" className="send-sheet">
		<h2 className="send-title">友だちに送る</h2>
		<SendPanel moment={moment} song={song} />
	</Sheet>
);

export default SendSheet;
