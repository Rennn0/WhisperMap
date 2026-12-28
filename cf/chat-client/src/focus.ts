/** For `oncreate`. Skips touch screens, where focus would open the keyboard over the page. */
export const focusOnDesktop = ({ dom }: { dom: Element }): void => {
	if (matchMedia("(hover: hover)").matches) (dom as HTMLElement).focus();
};
