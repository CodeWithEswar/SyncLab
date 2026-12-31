import { useState } from 'react';
import { Link } from 'react-router';
import { Button, Icon } from '@synclab/ui';

const tasks = ['Tickets', 'Map', 'Camera'];
const initialList = [true, false, false];

// A pair of ephemeral checklist views. The preview never touches a real workspace or transport.
export function OfflinePreview() {
  const [online, setOnline] = useState(false);
  const [phone, setPhone] = useState(initialList);
  const [desktop, setDesktop] = useState(initialList);
  const [transfer, setTransfer] = useState(0);
  const changes = phone.filter((checked, index) => checked !== desktop[index]).length;

  function send(list: boolean[]) {
    setDesktop(list);
    setTransfer((value) => value + 1);
  }

  function toggleTask(index: number) {
    const next = phone.map((checked, i) => (i === index ? !checked : checked));
    setPhone(next);
    if (online) send(next);
  }

  return (
    <section
      id="offline"
      aria-labelledby="offline-title"
      className="sl-panel sl-preview grid items-center gap-10 px-4 py-12 sm:p-12 lg:grid-cols-[2fr_3fr] lg:p-16"
    >
      <div className="text-center lg:text-left">
        <h2 id="offline-title" className="sl-title">
          Take a device offline
        </h2>
        <p className="sl-description mx-auto max-w-sm lg:mx-0">
          Check an item on the phone. Reconnect to see the same change on the laptop. This demo runs
          in your browser.
        </p>
        <Link className="sl-link" to="/network">
          Explore network conditions <Icon name="arrowRight" size={15} />
        </Link>
      </div>
      <div className="mx-auto w-full max-w-xl text-center">
        <div className="sl-devices" data-online={online}>
          <div className="sl-phone">
            <h3>Trip prep</h3>
            {tasks.map((task, index) => (
              <button
                type="button"
                key={task}
                className="sl-task"
                aria-pressed={phone[index]}
                onClick={() => toggleTask(index)}
              >
                <span>{phone[index] && <Icon name="check" size={14} />}</span>
                {task}
              </button>
            ))}
          </div>
          <div aria-hidden="true" className="sl-channel">
            <div className="sl-signal">
              <Icon name={online ? 'network' : 'networkOff'} size={19} />
            </div>
            {online && transfer > 0 && (
              <div className="sl-burst" key={transfer}>
                <i />
                <i />
                <i />
              </div>
            )}
          </div>
          <div className="sl-laptop" role="group" aria-label="Laptop checklist">
            <h3>Trip prep</h3>
            {tasks.map((task, index) => (
              <div key={task} className="sl-task" data-checked={desktop[index]}>
                <span>{desktop[index] && <Icon name="check" size={14} />}</span>
                {task}
                <span className="sr-only">{desktop[index] ? ' complete' : ' incomplete'}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="mt-9 flex flex-wrap items-center justify-center gap-x-5 gap-y-3">
          <Button
            className="rounded-full"
            onClick={() => {
              if (!online && changes) send(phone);
              else setTransfer(0);
              setOnline(!online);
            }}
          >
            {online ? 'Disconnect' : 'Reconnect'}
            <Icon name={online ? 'networkOff' : 'network'} size={16} />
          </Button>
          <p role="status" className="text-sm text-[var(--foreground-muted)]">
            {online
              ? 'Both devices in sync'
              : changes
                ? `${changes} ${changes === 1 ? 'change' : 'changes'} offline`
                : 'Phone offline'}
          </p>
        </div>
      </div>
    </section>
  );
}
