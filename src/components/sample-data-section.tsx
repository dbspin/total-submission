import { clearSampleDataAction, loadSampleDataAction } from "@/server/actions";
import { sampleDataLoaded } from "@/server/sample/sample-data";

const buttonClass =
  "flex h-8 items-center gap-1.5 rounded-md border border-line bg-surface px-2.5 text-[13px] text-ink-soft transition-colors hover:border-line-strong hover:text-ink";

/** Settings: look around with made-up data, then clear it in one click. */
export function SampleDataSection({ params }: { params: { sample?: string } }) {
  const loaded = sampleDataLoaded();
  return (
    <section id="sample" className="card p-5">
      <h2 className="font-serif text-sm font-semibold text-ink">Sample data</h2>
      <p className="mt-1 text-[11.5px] leading-relaxed text-ink-faint">
        Fills the app with clearly made-up projects, applications, calls, jobs and events (Example
        Films and friends) so you can try it before adding your own. Sample items are marked
        &ldquo;sample&rdquo;, never sync to your other computers, never go into a share file, and
        clearing them removes only them.
      </p>
      {params.sample ? (
        <p className="mt-3 rounded-lg border border-line bg-surface px-3 py-2 text-[12.5px] text-ink-soft">
          {params.sample}
        </p>
      ) : null}
      <div className="mt-4">
        {loaded ? (
          <form action={clearSampleDataAction}>
            <input type="hidden" name="return_to" value="settings" />
            <button type="submit" className={buttonClass} data-tip="Removes only the sample items">
              Clear sample data
            </button>
          </form>
        ) : (
          <form action={loadSampleDataAction}>
            <button type="submit" className={buttonClass} data-tip="Adds made-up items you can clear again">
              Load sample data
            </button>
          </form>
        )}
      </div>
    </section>
  );
}
