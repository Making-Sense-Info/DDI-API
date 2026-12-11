# `references` and DDI-L 3.3 content models

Source of truth for schema shapes: [DDI Lifecycle 3.3 model](https://docs.ddialliance.org/DDI-Lifecycle/3.3/model/) and the [XML Schema docs](https://docs.ddialliance.org/DDI-Lifecycle/3.3/xmlschema/).

The query parameter `references=none|children|all` asks the API to **materialize** linked objects. That must respect what the parent element’s content model allows.

## Two resolution modes

| Mode | When the parent XSD allows… | What the API does |
|------|-----------------------------|-------------------|
| **In-place embed** | `(Thing \| r:ThingReference)*` | On `children` / `all`, put full `Thing` **inside** the parent (schemes). |
| **Sibling only** | `r:ThingReference*` only (no `Thing`) | Keep the reference **inside** the parent; put full `Thing` as a **sibling** in the `g:ResourcePackage` (XML) or under JSON `included` (Making Sense JSON). |

Never replace a reference-only slot with an inline object in DDI XML. That payload is schema-invalid.

## Containers in this API’s scope

### In-place embed allowed (scheme members)

| Parent | Member content (3.3) | Docs |
|--------|----------------------|------|
| `l:VariableScheme` | `(Variable \| r:VariableReference)*` then `(VariableGroup \| VariableGroupReference)*` | [VariableScheme](https://docs.ddialliance.org/DDI-Lifecycle/3.3/xmlschema/schemas/logicalproduct_xsd/elements/VariableScheme.html) |
| `c:ConceptScheme` | `(Concept \| r:ConceptReference)*` then `(ConceptGroup \| ConceptGroupReference)*` | [ConceptScheme](https://docs.ddialliance.org/DDI-Lifecycle/3.3/xmlschema/schemas/conceptualcomponent_xsd/elements/ConceptScheme.html) |
| `l:CodeListScheme` | `(CodeList \| r:CodeListReference)*` then `(CodeListGroup \| CodeListGroupReference)*` | [CodeListScheme](https://docs.ddialliance.org/DDI-Lifecycle/3.3/xmlschema/schemas/logicalproduct_xsd/elements/CodeListScheme.html) |
| `l:CategoryScheme` | `(Category \| r:CategoryReference)*` then `(CategoryGroup \| CategoryGroupReference)*` | [CategoryScheme](https://docs.ddialliance.org/DDI-Lifecycle/3.3/xmlschema/schemas/logicalproduct_xsd/elements/CategoryScheme.html) |
| `d:MeasurementScheme` | `(MeasurementItem \| r:MeasurementItemReference)*` then `(MeasurementGroup \| MeasurementGroupReference)*` | [MeasurementScheme](https://docs.ddialliance.org/DDI-Lifecycle/3.3/xmlschema/schemas/datacollection_xsd/elements/MeasurementScheme.html) |
| `c:UniverseScheme` | `(Universe \| r:UniverseReference)*` then `(UniverseGroup \| UniverseGroupReference)*` | [UniverseScheme](https://docs.ddialliance.org/DDI-Lifecycle/3.3/xmlschema/schemas/conceptualcomponent_xsd/elements/UniverseScheme.html) |
| `d:InstrumentScheme` | `(Instrument \| r:InstrumentReference)*` then `(InstrumentGroup \| InstrumentGroupReference)*` | [InstrumentScheme](https://docs.ddialliance.org/DDI-Lifecycle/3.3/xmlschema/schemas/datacollection_xsd/elements/InstrumentScheme.html) |
| `r:OtherMaterialScheme` | `(OtherMaterial \| r:OtherMaterialReference)*` then `(OtherMaterialGroup \| OtherMaterialGroupReference)*` | [OtherMaterialScheme](https://docs.ddialliance.org/DDI-Lifecycle/3.3/xmlschema/schemas/reusable_xsd/elements/OtherMaterialScheme.html) |

On `references=children|all`, schemes **may** embed member objects (and nested groups as full group elements). Nested **group members** remain references (see below).

ResourcePackage XSD order places `r:OtherMaterialScheme` **before** logical products.

### Sibling only — group members (refs only)

| Parent | Member content (3.3) | Docs |
|--------|----------------------|------|
| `l:VariableGroup` | `(r:VariableReference \| VariableGroupReference)*` | [VariableGroup](https://docs.ddialliance.org/DDI-Lifecycle/3.3/xmlschema/schemas/logicalproduct_xsd/elements/VariableGroup.html) |
| `c:ConceptGroup` | `(r:ConceptReference \| ConceptGroupReference)*` | [ConceptGroup](https://docs.ddialliance.org/DDI-Lifecycle/3.3/xmlschema/schemas/conceptualcomponent_xsd/elements/ConceptGroup.html) |
| `l:CodeListGroup` | `(r:CodeListReference \| CodeListGroupReference)*` | [CodeListGroup](https://docs.ddialliance.org/DDI-Lifecycle/3.3/xmlschema/schemas/logicalproduct_xsd/elements/CodeListGroup.html) |
| `l:CategoryGroup` | `(r:CategoryReference \| CategoryGroupReference)*` | [CategoryGroup](https://docs.ddialliance.org/DDI-Lifecycle/3.3/xmlschema/schemas/logicalproduct_xsd/elements/CategoryGroup.html) |
| `d:MeasurementGroup` | `(r:MeasurementItemReference \| MeasurementGroupReference)*` | [MeasurementGroup](https://docs.ddialliance.org/DDI-Lifecycle/3.3/xmlschema/schemas/datacollection_xsd/elements/MeasurementGroup.html) |
| `c:UniverseGroup` | `(r:UniverseReference \| UniverseGroupReference)*` | [UniverseGroup](https://docs.ddialliance.org/DDI-Lifecycle/3.3/xmlschema/schemas/conceptualcomponent_xsd/elements/UniverseGroup.html) |
| `d:InstrumentGroup` | `(r:InstrumentReference \| InstrumentGroupReference)*` | [InstrumentGroup](https://docs.ddialliance.org/DDI-Lifecycle/3.3/xmlschema/schemas/datacollection_xsd/elements/InstrumentGroup.html) |
| `r:OtherMaterialGroup` | `(r:OtherMaterialReference \| OtherMaterialGroupReference)*` | [OtherMaterialGroup](https://docs.ddialliance.org/DDI-Lifecycle/3.3/xmlschema/schemas/reusable_xsd/elements/OtherMaterialGroup.html) |

Example — **illegal** even with `references=children`:

```xml
<l:VariableGroup>
  <l:Variable>...</l:Variable>  <!-- NOT in content model -->
</l:VariableGroup>
```

**Legal** resolution:

```xml
<g:ResourcePackage>
  <l:VariableGroup>
    <r:VariableReference>...</r:VariableReference>
  </l:VariableGroup>
  <l:Variable>...</l:Variable>  <!-- sibling -->
</g:ResourcePackage>
```

### Special case — `g:Group` (packaging / study series)

| Parent | Member content (3.3) | Docs |
|--------|----------------------|------|
| `g:Group` | `(s:StudyUnit \| r:StudyUnitReference)*` (and nested `Group`) | [Group](https://docs.ddialliance.org/DDI-Lifecycle/3.3/xmlschema/schemas/group_xsd/elements/Group.html) |

Both embed and reference are schema-valid. **This profile** keeps `r:StudyUnitReference` inside the group and appends `s:StudyUnit` siblings when `references=children|all` (same ResourcePackage pattern as other groups), so clients share one resolution shape.

Optional `g:TypeOfGroup` uses the Bassac / Mekong CV codes **Catalog** | **Dataset** (DDI→DCAT). Packaging `g:Group` may also hold `r:PhysicalInstanceReference` and nested `r:GroupReference` (XSD order: PhysicalInstance* → StudyUnit* → Group*). Those stay references inside the parent; resolved targets are ResourcePackage siblings on `references=children|all`.

Instrument packaging memberships are **not** emitted as `g:Group` children (instruments stay on StudyUnit via `instrumentReference` / DataCollection).

MeasurementItems attached to a packaging group or StudyUnit are **not** legal direct children of `g:Group` / `s:StudyUnit`. This profile emits `r:MeasurementSchemeReference` and a synthetic `d:MeasurementScheme` ResourcePackage sibling when those items are listed.

### Sibling only — typical `*Reference` properties on items

These slots are reference elements only (no inline substitute in the parent):

| Parent | Property (examples) |
|--------|---------------------|
| `l:Variable` | `r:ConceptReference`, `r:SourceVariableReference`, `r:RepresentedVariableReference`, `r:UniverseReference`, … |
| `c:Concept` | `c:SubclassOfReference`, `c:ExcludesConceptReference`, `c:IncludesConceptReference` |
| `l:Code` | `r:CategoryReference` (required) |
| `l:CodeList` | `r:CategorySchemeReference` |
| `l:VariableGroup` (etc.) | optional defining `r:ConceptReference` / universe refs |
| any versionable item (`l:Variable`, `d:MeasurementItem`, `d:QuestionItem`, `d:Instrument`, `g:Group`, `s:StudyUnit`, groups, …) | `r:RelatedOtherMaterialReference` (JSON `relatedOtherMaterialReference`, array) |
| any Identifiable/Versionable (broader than RelatedOtherMaterialReference: also Concept / Code / Category / schemes / PhysicalInstance / DataSet, …) | `r:UserAttributePair` (JSON `userAttributePair`, array) — inline `StandardKeyValuePairType` (`attributeKey` / `attributeValue` CodeValue); not a reference slot and not a separate collection |

On `references=children|all`:

- **XML:** keep the `*Reference` on the parent; append the target object as a ResourcePackage sibling.
- **JSON (Making Sense):** keep the `*Reference` property; put materialized objects in `included` (array). Do **not** rename `conceptReference` → `concept` for new clients; legacy rename may still appear in older examples and must not be serialized as nested XML.

## Profile summary for implementers

1. `none` — identifiers / references only everywhere.
2. `children` / `all` —
   - **Schemes:** embed members in place.
   - **Groups (Variable/Concept/CodeList/Category):** never embed members; sibling / `included` only.
   - **`g:Group`:** this profile = refs inside + sibling StudyUnits / PhysicalInstances / nested Groups; optional TypeOfGroup Catalog|Dataset; no Instrument as child.
   - **Item `*Reference` slots:** refs inside + sibling / `included`.
3. `all` adds recursive expansion of those resolved objects (same embed-vs-sibling rules at each hop).

### Questionnaire / datacollection (Making Sense profile)

| Parent | Member content (this profile) | Resolution |
|--------|-------------------------------|------------|
| `d:ControlConstructScheme` | ControlConstruct members (Sequence, QuestionConstruct, …) | **In-place embed** allowed (same as other schemes). |
| `d:Instrument` | `d:ControlConstructReference` only; CCS is **not** nested in Instrument | Keep refs inside Instrument; emit `d:ControlConstructScheme` as ResourcePackage **sibling**. |
| `d:QuestionConstruct` | `r:QuestionReference` | Ref-only → Question sibling / JSON `included` on `references=children\|all`. |
| `d:QuestionItem` | Response domain inline; `r:ConceptReference`; optional profile `r:VariableReference` | Variables / CodeLists via `included` on `references=children\|all` (Question GET or Instrument expansion). |
| `d:MeasurementItem` | Intent / NumericDomain+unit; optional profile `r:VariableReference` | Variables via `included` on `references=children\|all`. |
| `r:OtherMaterial` | `r:TypeOfMaterial`; `r:ExternalURLReference` (JSON `url` / `externalURLReference`) | Standalone item; scheme embed, or target of `r:RelatedOtherMaterialReference` from any versionable item. |
| `s:StudyUnit` | `instrumentReference` (profile); optional `r:MeasurementSchemeReference`; `r:RelatedOtherMaterialReference`; optional `r:UserAttributePair` | Ref-only for Instruments / MeasurementScheme / OtherMaterials as siblings when resolved; user attribute pairs stay inline. |

Instrument GET: `references=children` → Questions in `included` / XML siblings; `references=all` → also Variables / CodeLists linked from those questions.

## Checklist when extending the API

When adding a new DDI type:

1. Open its 3.3 content model (XML Schema page).
2. Classify each child as **embed-allowed** or **ref-only**.
3. Wire `references` accordingly; add a row to the tables above.
4. Cover both JSON (`included` / scheme embed) and XML (ResourcePackage siblings) in the mock.
