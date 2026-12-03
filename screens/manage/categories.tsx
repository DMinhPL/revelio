import { getCategories, getGroups, type CategoryRow, type GroupRow } from '@/core/queries/catalog';
import {
  addCategoryAlias,
  archiveCategory,
  archiveGroup,
  deleteCategory,
  deleteGroup,
  mergeCategories,
  removeCategoryAlias,
  restoreCategory,
  restoreGroup,
  saveCategory,
  saveGroup,
} from '@/core/actions/catalog';
import { Page } from '@/components/layout/page';
import { PageHeader, Section } from '@/components/layout/page-header';
import { Dot } from '@/components/finance/amount';
import { ActionButton, ActionForm } from '@/components/forms/action-form';
import { EnumSelect, Field, Select } from '@/components/forms/fields';
import { behaviors, flows, natures, txnTypes } from '@/core/domain/schemas';
import { NATURE_LABEL, TXN_TYPE_LABEL } from '@/core/domain/format';

export async function ManageCategories() {
  const [groups, categories] = await Promise.all([
    getGroups({ includeArchived: true }),
    getCategories(),
  ]);
  const groupOptions = groups
    .filter((g) => !g.archived_at)
    .map((g) => ({ id: g.id, label: g.name }));
  const activeCats = categories
    .filter((c) => !c.archived_at)
    .map((c) => ({ id: c.id, label: c.name }));
  return (
    <Page className="manage-categories">
      <PageHeader
        className="manage-categories__header"
        title="Categories & groups"
        subtitle="Spending groups (nhóm chi tiêu) → categories (danh mục). Used items can't be deleted: merge or archive them."
      />
      {groups.map((g) => {
        const cats = categories.filter((c) => c.group_id === g.id);
        return (
          <Section
            key={g.id}
            className={
              g.archived_at
                ? 'manage-categories__group manage-categories__group--archived'
                : 'manage-categories__group'
            }
            title={`${g.name} — ${g.name_vi}`}
            actions={
              <div className="manage-categories__group-actions flex items-center gap-1">
                <span className="manage-categories__group-meta mr-2 text-[12px] text-ink-2/60">
                  flow: {g.flow}
                  {g.archived_at && ' · archived'}
                </span>
                <Editor label="Edit group">
                  <GroupForm g={g} />
                </Editor>
                {g.archived_at ? (
                  <ActionButton action={restoreGroup} fields={{ id: g.id }} label="Restore" />
                ) : (
                  <ActionButton action={archiveGroup} fields={{ id: g.id }} label="Archive" />
                )}
                {cats.length === 0 && (
                  <ActionButton
                    action={deleteGroup}
                    fields={{ id: g.id }}
                    label="Delete"
                    variant="danger"
                    confirm={`Delete group ${g.name}?`}
                  />
                )}
              </div>
            }
          >
            <table className="manage-categories__category-table tbl">
              <thead>
                <tr>
                  <th>Category</th>
                  <th>Type</th>
                  <th>Nature</th>
                  <th>Behavior</th>
                  <th className="r">Used by</th>
                  <th>Aliases (import names)</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {cats.map((c) => (
                  <tr
                    key={c.id}
                    className={
                      c.archived_at
                        ? 'manage-categories__category-row manage-categories__category-row--archived opacity-50'
                        : 'manage-categories__category-row'
                    }
                  >
                    <td className="manage-categories__category-name-cell">
                      <span className="manage-categories__category-name flex items-center gap-2 font-medium">
                        <Dot color={c.color ?? g.color} />
                        {c.name}
                      </span>
                      <span className="manage-categories__category-name-vi text-[12px] text-ink-2/60">
                        {c.name_vi}
                        {c.archived_at && ' · archived'}
                      </span>
                    </td>
                    <td className="manage-categories__category-type text-[13px]">
                      {TXN_TYPE_LABEL[c.default_type]}
                    </td>
                    <td className="manage-categories__category-nature text-[13px]">
                      {c.default_nature}
                    </td>
                    <td className="manage-categories__category-behavior text-[13px]">
                      {c.default_behavior}
                    </td>
                    <td className="manage-categories__category-usage r text-[13px]">
                      {c.txn_count} txns · {c.budget_count} budgets · {c.sub_count} subs
                    </td>
                    <td className="manage-categories__category-aliases text-[12px]">
                      <div className="manage-categories__alias-list flex flex-wrap gap-1">
                        {c.aliases.map((a) => (
                          <span
                            key={a}
                            className="manage-categories__alias inline-flex items-center gap-1 rounded bg-track px-1.5 py-0.5"
                          >
                            {a}
                            <ActionButton
                              action={removeCategoryAlias}
                              fields={{ alias: a }}
                              label="×"
                              title="Remove alias"
                            />
                          </span>
                        ))}
                      </div>
                      <ActionForm
                        action={addCategoryAlias}
                        inline
                        submitLabel="+"
                        submitClassName="btn-ghost btn-sm"
                        className="manage-categories__alias-form mt-1"
                      >
                        <input type="hidden" name="targetId" value={c.id} />
                        <input
                          className="manage-categories__alias-input input h-7 w-32 text-[12px]"
                          name="alias"
                          placeholder="add alias"
                          required
                        />
                      </ActionForm>
                    </td>
                    <td className="manage-categories__category-actions-cell text-right">
                      <div className="manage-categories__category-actions flex flex-wrap justify-end gap-1">
                        <Editor label="Edit">
                          <CategoryForm c={c} groups={groupOptions} parents={activeCats} />
                        </Editor>
                        {!c.archived_at && (
                          <Editor label="Merge">
                            <ActionForm
                              className="manage-categories__merge-form"
                              action={mergeCategories}
                              submitLabel="Merge"
                              confirm={`Move every transaction, budget and alias of "${c.name}" into the target and delete "${c.name}"?`}
                            >
                              <input type="hidden" name="fromId" value={c.id} />
                              <Field label={`Merge "${c.name}" into`}>
                                <Select
                                  className="manage-categories__merge-select"
                                  name="intoId"
                                  options={activeCats.filter((x) => x.id !== c.id)}
                                  required
                                />
                              </Field>
                              <p className="manage-categories__merge-hint text-[12px] text-ink-2/70">
                                The old name becomes an alias, so re-imports still map.
                              </p>
                            </ActionForm>
                          </Editor>
                        )}
                        {c.archived_at ? (
                          <ActionButton
                            action={restoreCategory}
                            fields={{ id: c.id }}
                            label="Restore"
                          />
                        ) : (
                          <ActionButton
                            action={archiveCategory}
                            fields={{ id: c.id }}
                            label="Archive"
                          />
                        )}
                        {Number(c.txn_count) + Number(c.budget_count) + Number(c.sub_count) ===
                          0 && (
                          <ActionButton
                            action={deleteCategory}
                            fields={{ id: c.id }}
                            label="Delete"
                            variant="danger"
                            confirm={`Delete ${c.name}?`}
                          />
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Section>
        );
      })}
      <div className="manage-categories__create grid gap-6 lg:grid-cols-2">
        <Section title="Add category" className="manage-categories__add-category">
          <div className="manage-categories__add-category-card card">
            <CategoryForm groups={groupOptions} parents={activeCats} />
          </div>
        </Section>
        <Section title="Add group" className="manage-categories__add-group">
          <div className="manage-categories__add-group-card card">
            <GroupForm />
          </div>
        </Section>
      </div>
    </Page>
  );
}

function Editor({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <details className="category-editor relative">
      <summary className="category-editor__toggle btn btn-ghost btn-sm list-none">{label}</summary>
      <div className="category-editor__panel absolute right-0 z-20 mt-1 w-[460px] rounded-card bg-white p-4 text-left shadow-xl ring-1 ring-divider">
        {children}
      </div>
    </details>
  );
}

function GroupForm({ g }: { g?: GroupRow }) {
  return (
    <ActionForm
      className="group-form"
      action={saveGroup}
      reset={!g}
      submitLabel={g ? 'Save group' : 'Add group'}
    >
      {g && <input type="hidden" name="id" value={g.id} />}
      <div className="group-form__fields grid grid-cols-2 gap-3">
        <Field label="Code">
          <input
            className="group-form__code-input input"
            name="code"
            defaultValue={g?.code}
            required
            pattern="[a-z0-9_]+"
          />
        </Field>
        <Field label="Flow" hint="Changing expense ↔ transfer changes what counts as spending">
          <EnumSelect
            className="group-form__flow-select"
            name="flow"
            values={flows}
            defaultValue={g?.flow}
          />
        </Field>
        <Field label="Name">
          <input
            className="group-form__name-input input"
            name="name"
            defaultValue={g?.name}
            required
          />
        </Field>
        <Field label="Vietnamese name">
          <input
            className="group-form__name-vi-input input"
            name="nameVi"
            defaultValue={g?.name_vi}
            required
          />
        </Field>
        <Field label="Color">
          <input
            className="group-form__color-input input"
            name="color"
            defaultValue={g?.color ?? ''}
            placeholder="#DC3434"
          />
        </Field>
        <Field label="Order">
          <input
            className="group-form__sort-order-input input"
            type="number"
            name="sortOrder"
            defaultValue={g?.sort_order ?? 0}
          />
        </Field>
      </div>
    </ActionForm>
  );
}

function CategoryForm({
  c,
  groups,
  parents,
}: {
  c?: CategoryRow;
  groups: { id: number; label: string }[];
  parents: { id: number; label: string }[];
}) {
  return (
    <ActionForm
      className="category-form"
      action={saveCategory}
      reset={!c}
      submitLabel={c ? 'Save category' : 'Add category'}
    >
      {c && <input type="hidden" name="id" value={c.id} />}
      <div className="category-form__fields grid grid-cols-2 gap-3">
        <Field label="Name (as in the sheet)">
          <input
            className="category-form__name-input input"
            name="name"
            defaultValue={c?.name}
            required
          />
        </Field>
        <Field label="Vietnamese name">
          <input
            className="category-form__name-vi-input input"
            name="nameVi"
            defaultValue={c?.name_vi ?? ''}
          />
        </Field>
        <Field label="Code">
          <input
            className="category-form__code-input input"
            name="code"
            defaultValue={c?.code}
            required
            pattern="[a-z0-9_]+"
          />
        </Field>
        <Field label="Group" hint={c ? 'Moving re-buckets past reports' : undefined}>
          <Select
            className="category-form__group-select"
            name="groupId"
            options={groups}
            defaultValue={c?.group_id}
            required
          />
        </Field>
        <Field label="Parent (optional)">
          <Select
            className="category-form__parent-select"
            name="parentId"
            options={parents.filter((p) => p.id !== c?.id)}
            defaultValue={c?.parent_id}
          />
        </Field>
        <Field label="Default type">
          <EnumSelect
            className="category-form__default-type-select"
            name="defaultType"
            values={txnTypes}
            labels={TXN_TYPE_LABEL}
            defaultValue={c?.default_type ?? 'expense'}
          />
        </Field>
        <Field label="Default nature">
          <EnumSelect
            className="category-form__default-nature-select"
            name="defaultNature"
            values={natures}
            labels={NATURE_LABEL}
            defaultValue={c?.default_nature ?? 'other'}
          />
        </Field>
        <Field label="Cost behavior">
          <EnumSelect
            className="category-form__default-behavior-select"
            name="defaultBehavior"
            values={behaviors}
            defaultValue={c?.default_behavior ?? 'variable'}
          />
        </Field>
        <Field label="Color">
          <input
            className="category-form__color-input input"
            name="color"
            defaultValue={c?.color ?? ''}
            placeholder="#EAB7B7"
          />
        </Field>
        <Field label="Order">
          <input
            className="category-form__sort-order-input input"
            type="number"
            name="sortOrder"
            defaultValue={c?.sort_order ?? 0}
          />
        </Field>
      </div>
    </ActionForm>
  );
}
