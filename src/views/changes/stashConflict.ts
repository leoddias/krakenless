/** The sentence the user agrees to before the autostash is dropped. */
export function dropAutostashQuestion(oid: string): string {
  return `Unstage your changes, keeping every file as it is on disk (new files stay added), and drop the autostash (${oid.slice(0, 10)}) that held them? Your resolved files are the changes now; the stash is the copy from before the conflict.`;
}
