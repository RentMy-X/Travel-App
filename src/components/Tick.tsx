import Icon from "./Icon";

/** One of the three things of the beta test: a green tick when it is done, else its number or an empty circle. */
export default function Tick({ on, n, small }: { on: boolean; n?: number; small?: boolean }) {
  return (
    <span className={`flex shrink-0 items-center justify-center rounded-full border-2 font-bold ${small ? "size-[26px]" : "size-[34px]"} ${on ? "border-[#15803d] bg-[#15803d] text-white" : "border-[#b9bcbe] text-muted"}`}>
      {on ? <Icon name="check" size={small ? 15 : 19} width={3} /> : n}<span className="sr-only">{on ? "Done" : "Not done yet"}</span>
    </span>
  );
}
