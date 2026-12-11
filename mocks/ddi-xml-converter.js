/**
 * DDI XML Converter
 *
 * Converts JSON API responses to DDI-L 3.3 XML following the Making Sense profile
 * (aligned with Mekong conversion `toDOM`).
 */

const builder = require('xmlbuilder');

const DDI_NAMESPACES = {
  'c': 'ddi:conceptualcomponent:3_3',
  'd': 'ddi:datacollection:3_3',
  'g': 'ddi:group:3_3',
  'i': 'ddi:instance:3_3',
  'l': 'ddi:logicalproduct:3_3',
  'pi': 'ddi:physicalinstance:3_3',
  'r': 'ddi:reusable:3_3',
  's': 'ddi:studyunit:3_3'
};

/**
 * Flatten primary objects + schema-legal siblings for ResourcePackage.
 * Ref-only slots never nest full targets inside the parent (see docs/REFERENCES.md).
 */
function flattenForResourcePackage(jsonData) {
  const items = Array.isArray(jsonData) ? jsonData : [jsonData];
  const flat = [];
  const seen = new Set();

  function push(obj) {
    if (!obj || typeof obj !== 'object') return;
    const key = obj.urn || `${obj.agencyID || ''}:${obj.id || ''}:${obj.version || ''}`;
    if (key !== ':' && seen.has(key)) return;
    if (key !== ':') seen.add(key);
    flat.push(obj);
  }

  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    const { included, ...primary } = item;
    push(primary);
    collectRefOnlySiblings(primary).forEach(push);
    if (Array.isArray(included)) included.forEach(push);
  }
  return flat;
}

/** Full objects wrongly attached on ref-only JSON properties → ResourcePackage siblings. */
function collectRefOnlySiblings(obj) {
  const siblings = [];
  if (!obj || typeof obj !== 'object') return siblings;

  const take = (value) => {
    if (!value) return;
    if (Array.isArray(value)) value.forEach(take);
    else if (typeof value === 'object' && (value.typeOfObject || value.name || value.label || value.representation || value.codes)) {
      siblings.push(value);
      collectRefOnlySiblings(value).forEach(s => siblings.push(s));
    }
  };

  // Item *Reference slots that JSON may have denormalized
  take(obj.concept);
  take(obj.subclassOf);
  take(obj.sourceVariable);
  take(obj.category);
  take(obj.categoryScheme);
  if (obj.representation?.codeRepresentation?.codeList) {
    take(obj.representation.codeRepresentation.codeList);
  }

  // Group members: full objects listed beside *References (must not nest in XML)
  const type = obj.typeOfObject || obj.type;
  if (type === 'VariableGroup' || obj.variableReferences) take(obj.variables);
  if (type === 'ConceptGroup' || obj.conceptReferences) take(obj.concepts);
  if (type === 'CodeListGroup' || obj.codeListReferences) take(obj.codeLists);
  if (type === 'CategoryGroup' || obj.categoryReferences) take(obj.categories);
  if (type === 'Group' || obj.studyUnitReferences || obj.physicalInstanceReferences || obj.groupReferences) {
    take(obj.studyUnits);
    take(obj.physicalInstances);
    take(obj.groups);
  }
  if (type === 'MeasurementGroup' || obj.measurementReferences) take(obj.measurements);
  if (type === 'OtherMaterialGroup' || obj.otherMaterialReferences) take(obj.otherMaterials);
  if (type === 'UniverseGroup' || obj.universeReferences) take(obj.universes);
  if (type === 'InstrumentGroup' || obj.instrumentReferences) take(obj.instruments);
  take(obj.universe);

  // Questionnaire tree: CCS stays sibling of Instrument; Questions via included
  if (obj.controlConstructScheme) take(obj.controlConstructScheme);
  if (Array.isArray(obj.controlConstructScheme?.controlConstructs)) {
    // members stay inside scheme (embed allowed)
  }

  return siblings;
}

function convertToDDIXML(jsonData) {
  const root = builder.create('g:ResourcePackage', {
    version: '1.0',
    encoding: 'UTF-8'
  });

  Object.keys(DDI_NAMESPACES).forEach(prefix => {
    root.att(`xmlns:${prefix}`, DDI_NAMESPACES[prefix]);
  });
  root.att('xmlns', 'ddi:instance:3_3');

  flattenForResourcePackage(jsonData).forEach(item => convertObjectToDDI(root, item));

  return root.end({ pretty: true, indent: '   ', newline: '\n' });
}

function urnOf(ref) {
  if (!ref) return null;
  if (typeof ref === 'string') return ref;
  return ref.urn || `urn:ddi:${ref.agencyID}:${ref.id}:${ref.version}`;
}

function typeOf(ref, fallback) {
  if (!ref || typeof ref === 'string') return fallback;
  return ref.typeOfObject || ref.type || fallback;
}

function addReference(parent, elementName, ref, defaultType) {
  if (!ref) return;
  const refEle = parent.ele(elementName);
  refEle.ele('r:URN', urnOf(ref));
  refEle.ele('r:TypeOfObject', typeOf(ref, defaultType));
}

function isIdentifierOnly(member) {
  if (typeof member === 'string') return true;
  if (!member || typeof member !== 'object') return true;
  // Full objects carry name and/or label (or representation / codes).
  return Boolean(member.id) && !member.name && !member.label && !member.representation && !member.codes;
}

function appendName(element, elementName, names) {
  if (!names || !Array.isArray(names)) return;
  names.forEach(n => {
    element.ele(elementName)
      .ele('r:String', n.value).att('xml:lang', n.lang);
  });
}

function appendLabel(element, labels) {
  if (!labels || !Array.isArray(labels) || labels.length === 0) return;
  const labelEle = element.ele('r:Label');
  labels.forEach(l => {
    labelEle.ele('r:Content', l.value).att('xml:lang', l.lang);
  });
}

function appendDescription(element, descriptions) {
  if (!descriptions || !Array.isArray(descriptions) || descriptions.length === 0) return;
  // Mekong: one r:Description with multiple r:Content
  const descEle = element.ele('r:Description');
  descriptions.forEach(d => {
    descEle.ele('r:Content', d.value).att('xml:lang', d.lang);
  });
}

/** DDI CodeValueType / ValueType: element text + optional CV / otherValue attributes. */
function appendCodeValue(parent, elementName, codeValue) {
  if (codeValue == null) return;
  const cv = typeof codeValue === 'string' ? { value: codeValue } : codeValue;
  if (!cv || typeof cv !== 'object' || cv.value == null) return;
  const ele = parent.ele(elementName, cv.value);
  const attrs = [
    'controlledVocabularyID',
    'controlledVocabularyName',
    'controlledVocabularyAgencyName',
    'controlledVocabularyVersionID',
    'controlledVocabularyURN',
    'otherValue'
  ];
  attrs.forEach(name => {
    if (cv[name] != null && cv[name] !== '') ele.att(name, cv[name]);
  });
}

function convertObjectToDDI(parent, obj) {
  if (!obj || typeof obj !== 'object') {
    return null;
  }

  const elementName = getDDIElementName(obj);
  const element = parent.ele(elementName);

  if (obj.isUniversallyUnique === true) {
    element.att('isUniversallyUnique', 'true');
  }

  if (obj.urn) {
    element.ele('r:URN', obj.urn);
  }

  // Optional full identity (Mekong fullIdentity=true): Agency / ID / Version
  if (obj.agencyID) {
    element.ele('r:Agency', obj.agencyID);
  }
  if (obj.id) {
    element.ele('r:ID', obj.id);
  }
  if (obj.version) {
    element.ele('r:Version', obj.version);
  }

  if (obj.userID) {
    element.ele('r:UserID', obj.userID.value).att('typeOfUserID', obj.userID.typeOfUserID);
  }

  // DDI IdentifiableType: r:UserAttributePair after UserID (StandardKeyValuePairType)
  [].concat(obj.userAttributePair || []).forEach(pair => {
    if (!pair || typeof pair !== 'object') return;
    const uap = element.ele('r:UserAttributePair');
    appendCodeValue(uap, 'r:AttributeKey', pair.attributeKey);
    appendCodeValue(uap, 'r:AttributeValue', pair.attributeValue);
  });

  // TypeOfVariableGroup / TypeOfGroup before name (Mekong VariableGroup / packaging Group)
  if (elementName === 'l:VariableGroup' && obj.typeOfVariableGroup) {
    element.ele('l:TypeOfVariableGroup', obj.typeOfVariableGroup);
  }
  if (elementName === 'g:Group' && obj.typeOfGroup) {
    element.ele('g:TypeOfGroup', obj.typeOfGroup);
  }

  // Names — scheme types use *SchemeName (Mekong createBase*)
  if (obj.name && Array.isArray(obj.name)) {
    switch (elementName) {
      case 'c:Concept':
        appendName(element, 'c:ConceptName', obj.name);
        break;
      case 'c:ConceptScheme':
        appendName(element, 'c:ConceptSchemeName', obj.name);
        break;
      case 'c:ConceptGroup':
        appendName(element, 'c:ConceptGroupName', obj.name);
        break;
      case 'c:Universe':
        appendName(element, 'c:UniverseName', obj.name);
        break;
      case 'c:UniverseScheme':
        appendName(element, 'c:UniverseSchemeName', obj.name);
        break;
      case 'c:UniverseGroup':
        appendName(element, 'c:UniverseGroupName', obj.name);
        break;
      case 'l:Variable':
        appendName(element, 'l:VariableName', obj.name);
        break;
      case 'l:VariableScheme':
        appendName(element, 'l:VariableSchemeName', obj.name);
        break;
      case 'l:VariableGroup':
        appendName(element, 'l:VariableGroupName', obj.name);
        break;
      case 'l:CodeList':
        appendName(element, 'l:CodeListName', obj.name);
        break;
      case 'l:CodeListScheme':
        appendName(element, 'l:CodeListSchemeName', obj.name);
        break;
      case 'l:CodeListGroup':
        appendName(element, 'l:CodeListGroupName', obj.name);
        break;
      case 'l:CategoryScheme':
        appendName(element, 'l:CategorySchemeName', obj.name);
        break;
      case 'g:Group':
        // Study series Group — Citation/Title preferred when present; fall back to name as Title
        break;
      case 's:StudyUnit':
        // StudyUnit uses Citation, not *Name — handled below if citation present
        break;
      case 'd:QuestionItem':
        appendName(element, 'd:QuestionItemName', obj.name);
        break;
      case 'd:QuestionGrid':
        appendName(element, 'd:QuestionGridName', obj.name);
        break;
      case 'd:MeasurementItem':
        appendName(element, 'd:MeasurementItemName', obj.name);
        break;
      case 'd:MeasurementScheme':
        appendName(element, 'd:MeasurementSchemeName', obj.name);
        break;
      case 'd:MeasurementGroup':
        appendName(element, 'd:MeasurementGroupName', obj.name);
        break;
      case 'r:OtherMaterial':
        appendName(element, 'r:OtherMaterialName', obj.name);
        break;
      case 'r:OtherMaterialScheme':
        appendName(element, 'r:OtherMaterialSchemeName', obj.name);
        break;
      case 'r:OtherMaterialGroup':
        appendName(element, 'r:OtherMaterialGroupName', obj.name);
        break;
      case 'd:Instrument':
        appendName(element, 'd:InstrumentName', obj.name);
        break;
      case 'd:InstrumentScheme':
        appendName(element, 'd:InstrumentSchemeName', obj.name);
        break;
      case 'd:InstrumentGroup':
        appendName(element, 'd:InstrumentGroupName', obj.name);
        break;
      case 'd:ControlConstructScheme':
        appendName(element, 'd:ControlConstructSchemeName', obj.name);
        break;
      case 'd:Sequence':
      case 'd:QuestionConstruct':
      case 'd:IfThenElse':
      case 'd:StatementItem':
      case 'd:ComputationItem':
      case 'd:Loop':
        appendName(element, 'd:ConstructName', obj.name);
        break;
      default:
        break;
    }
  }

  appendLabel(element, obj.label);
  appendDescription(element, obj.description);

  if (obj.typeOfUnit && elementName === 'c:Universe') {
    element.ele('c:TypeOfUnit', obj.typeOfUnit);
  }

  // DDI allows r:RelatedOtherMaterialReference on every versionable type (ref-only slot;
  // OtherMaterials are ResourcePackage siblings). Emitted right after identity / description.
  [].concat(obj.relatedOtherMaterialReference || []).forEach(ref =>
    addReference(element, 'r:RelatedOtherMaterialReference', ref, 'OtherMaterial'));

  // Variable: concept / source / basedOn / outParameter
  if (obj.basedOnReference) {
    const basedOn = element.ele('r:BasedOnObject');
    addReference(basedOn, 'r:BasedOnReference', obj.basedOnReference, 'Variable');
  }
  if (obj.outParameter) {
    const out = element.ele('r:OutParameter');
    if (obj.outParameter.isArray !== undefined) {
      out.att('isArray', String(obj.outParameter.isArray));
    }
    if (obj.outParameter.urn) out.ele('r:URN', obj.outParameter.urn);
    if (obj.outParameter.id) out.ele('r:ID', obj.outParameter.id);
  }

  // Ref-only slots: emit references only (full targets are ResourcePackage siblings).
  [].concat(obj.conceptReference || obj.concept || []).forEach(ref =>
    addReference(element, 'r:ConceptReference', ref, 'Concept'));
  addReference(element, 'c:SubclassOfReference', obj.subclassOfReference || obj.subclassOf, 'Concept');
  addReference(
    element,
    'r:SourceVariableReference',
    obj.sourceVariableReference || obj.sourceVariable,
    'Variable'
  );

  [].concat(obj.universeReference || []).forEach(ref =>
    addReference(element, 'r:UniverseReference', ref, 'Universe'));
  addReference(element, 'r:ProcessingInstructionReference', obj.processingInstructionReference, 'GenerationInstruction');
  addReference(element, 'r:MeasurementReference', obj.measurementReference, 'MeasurementItem');

  if (obj.representation) {
    const repEle = element.ele('l:VariableRepresentation');
    convertRepresentation(repEle, obj.representation);
  }

  // CodeList body
  if (elementName === 'l:CodeList') {
    if (obj.recommendedDataType !== undefined) {
      const rdt = element.ele('r:RecommendedDataType', String(obj.recommendedDataType));
      if (obj.recommendedDataTypeControlledVocabularyURN) {
        rdt.att('controlledVocabularyURN', obj.recommendedDataTypeControlledVocabularyURN);
      }
    }
    addReference(element, 'r:CategorySchemeReference', obj.categorySchemeReference, 'CategoryScheme');
    if (obj.categoryScheme) {
      convertObjectToDDI(element, obj.categoryScheme);
    }
    if (obj.codes && Array.isArray(obj.codes)) {
      obj.codes.forEach(code => convertCodeToDDI(element, code));
    }
  }

  // Scheme / group membership
  appendMemberArray(element, obj.concepts, 'c:Concept', 'Concept');
  appendMemberArray(element, obj.variables, 'l:Variable', 'Variable');
  appendMemberArray(element, obj.codeLists, 'l:CodeList', 'CodeList');
  appendMemberArray(element, obj.categories, 'l:Category', 'Category');
  appendMemberArray(element, obj.measurements, 'd:MeasurementItem', 'MeasurementItem');
  appendMemberArray(element, obj.otherMaterials, 'r:OtherMaterial', 'OtherMaterial');
  appendMemberArray(element, obj.universes, 'c:Universe', 'Universe');
  appendMemberArray(element, obj.instruments, 'd:Instrument', 'Instrument');

  // Groups inside schemes (Mekong: after members)
  if (obj.conceptGroups && Array.isArray(obj.conceptGroups)) {
    obj.conceptGroups.forEach(group => convertObjectToDDI(element, {
      ...group,
      typeOfObject: group.typeOfObject || 'ConceptGroup'
    }));
  }
  if (obj.variableGroups && Array.isArray(obj.variableGroups)) {
    obj.variableGroups.forEach(group => convertObjectToDDI(element, {
      ...group,
      typeOfObject: group.typeOfObject || 'VariableGroup'
    }));
  }
  if (obj.codeListGroups && Array.isArray(obj.codeListGroups)) {
    obj.codeListGroups.forEach(group => convertObjectToDDI(element, {
      ...group,
      typeOfObject: group.typeOfObject || 'CodeListGroup'
    }));
  }

  // Groups: members are reference-only in DDI 3.3 (except g:Group which also allows StudyUnit;
  // this profile always emits StudyUnitReference and puts StudyUnits as siblings).
  if (elementName === 'c:ConceptGroup') {
    const refs = obj.conceptReferences || obj.concepts || [];
    refs.forEach(ref => addReference(element, 'r:ConceptReference', ref, 'Concept'));
  }
  if (elementName === 'l:VariableGroup') {
    const refs = obj.variableReferences || obj.variables || [];
    refs.forEach(ref => addReference(element, 'r:VariableReference', ref, 'Variable'));
  }
  if (elementName === 'l:CodeListGroup') {
    const refs = obj.codeListReferences || obj.codeLists || [];
    refs.forEach(ref => addReference(element, 'r:CodeListReference', ref, 'CodeList'));
  }
  if (elementName === 'l:CategoryGroup') {
    const refs = obj.categoryReferences || obj.categories || [];
    refs.forEach(ref => addReference(element, 'r:CategoryReference', ref, 'Category'));
  }
  if (elementName === 'g:Group') {
    // XSD order: MeasurementSchemeReference (profile), then PhysicalInstance* → StudyUnit* → Group*
    // Instrument packaging memberships are not emitted as g:Group children.
    addReference(element, 'r:MeasurementSchemeReference', obj.measurementSchemeReference, 'MeasurementScheme');
    const piRefs = obj.physicalInstanceReferences || obj.physicalInstances || [];
    piRefs.forEach(ref => addReference(element, 'r:PhysicalInstanceReference', ref, 'PhysicalInstance'));
    const studyRefs = obj.studyUnitReferences || obj.studyUnits || [];
    studyRefs.forEach(ref => addReference(element, 'r:StudyUnitReference', ref, 'StudyUnit'));
    const groupRefs = obj.groupReferences || obj.groups || [];
    groupRefs.forEach(ref => addReference(element, 'r:GroupReference', ref, 'Group'));
  }
  if (elementName === 'd:MeasurementGroup') {
    const refs = obj.measurementReferences || obj.measurements || [];
    refs.forEach(ref => addReference(element, 'r:MeasurementItemReference', ref, 'MeasurementItem'));
  }
  if (elementName === 'r:OtherMaterialGroup') {
    const refs = obj.otherMaterialReferences || obj.otherMaterials || [];
    refs.forEach(ref => addReference(element, 'r:OtherMaterialReference', ref, 'OtherMaterial'));
  }
  if (elementName === 'c:UniverseGroup') {
    const refs = obj.universeReferences || obj.universes || [];
    refs.forEach(ref => addReference(element, 'r:UniverseReference', ref, 'Universe'));
  }
  if (elementName === 'd:InstrumentGroup') {
    const refs = obj.instrumentReferences || obj.instruments || [];
    refs.forEach(ref => addReference(element, 'r:InstrumentReference', ref, 'Instrument'));
  }
  if (obj.measurementGroups && Array.isArray(obj.measurementGroups)) {
    obj.measurementGroups.forEach(group => convertObjectToDDI(element, {
      ...group,
      typeOfObject: group.typeOfObject || 'MeasurementGroup'
    }));
  }
  if (obj.otherMaterialGroups && Array.isArray(obj.otherMaterialGroups)) {
    obj.otherMaterialGroups.forEach(group => convertObjectToDDI(element, {
      ...group,
      typeOfObject: group.typeOfObject || 'OtherMaterialGroup'
    }));
  }
  if (obj.universeGroups && Array.isArray(obj.universeGroups)) {
    obj.universeGroups.forEach(group => convertObjectToDDI(element, {
      ...group,
      typeOfObject: group.typeOfObject || 'UniverseGroup'
    }));
  }
  if (elementName === 'g:Group' && obj.name && Array.isArray(obj.name) && !obj.citation) {
    const citation = element.ele('r:Citation');
    const title = citation.ele('r:Title');
    obj.name.forEach(n => {
      const str = title.ele('r:String', n.value || '');
      if (n.lang) str.att('xml:lang', n.lang);
    });
  }

  // Code (standalone path) — CategoryReference only (no nested Category)
  if (elementName === 'l:Code') {
    addReference(element, 'r:CategoryReference', obj.categoryReference || obj.category, 'Category');
    if (obj.value !== undefined) {
      element.ele('r:Value', String(obj.value));
    }
  }

  // StudyUnit citation (minimal)
  if (elementName === 's:StudyUnit' && obj.title) {
    const citation = element.ele('r:Citation');
    const title = citation.ele('r:Title');
    if (Array.isArray(obj.title)) {
      obj.title.forEach(t => title.ele('r:String', t.value).att('xml:lang', t.lang));
    } else {
      title.ele('r:String', String(obj.title));
    }
  }
  if (elementName === 's:StudyUnit') {
    addReference(element, 'r:MeasurementSchemeReference', obj.measurementSchemeReference, 'MeasurementScheme');
    const instrRefs = [].concat(obj.instrumentReference || []);
    instrRefs.forEach(ref => addReference(element, 'r:InstrumentReference', ref, 'Instrument'));
  }

  // OtherMaterial (TypeOfMaterial + ExternalURLReference)
  if (elementName === 'r:OtherMaterial') {
    if (obj.typeOfMaterial) {
      element.ele('r:TypeOfMaterial', obj.typeOfMaterial);
    }
    const url = obj.url || obj.externalURLReference;
    if (url) {
      element.ele('r:ExternalURLReference', url);
    }
  }

  // MeasurementItem (Making Sense profile — optional VariableReference)
  if (elementName === 'd:MeasurementItem') {
    if (Array.isArray(obj.intent)) {
      obj.intent.forEach(t => {
        const intent = element.ele('r:MeasurementItemIntent');
        intent.ele('r:Content', t.value).att('xml:lang', t.lang);
      });
    }
    if (obj.measureUnit) {
      const domain = element.ele('d:NumericDomain');
      domain.ele('r:MeasurementUnit', obj.measureUnit);
    }
    [].concat(obj.variableReference || []).forEach(ref =>
      addReference(element, 'r:VariableReference', ref, 'Variable'));
  }

  // QuestionItem / QuestionGrid (Making Sense profile)
  if (elementName === 'd:QuestionItem' || elementName === 'd:QuestionGrid') {
    if (Array.isArray(obj.questionText)) {
      obj.questionText.forEach(t => {
        const qt = element.ele('d:QuestionText');
        qt.ele('d:LiteralText').ele('d:Text', t.value).att('xml:lang', t.lang);
      });
    }
    if (obj.responseDomain) {
      appendResponseDomain(element, obj.responseDomain);
    }
    // Profile extension (not in strict QuestionItem content model): VariableReference
    [].concat(obj.variableReference || []).forEach(ref =>
      addReference(element, 'r:VariableReference', ref, 'Variable'));
  }

  // Instrument + ControlConstructScheme
  if (elementName === 'd:Instrument') {
    if (obj.typeOfInstrument) {
      element.ele('d:TypeOfInstrument', obj.typeOfInstrument);
    }
    addReference(element, 'r:StudyUnitReference', obj.studyUnitReference, 'StudyUnit');
    [].concat(obj.controlConstructReference || []).forEach(ref =>
      addReference(element, 'd:ControlConstructReference', ref, typeOf(ref, 'Sequence')));
  }

  if (elementName === 'd:ControlConstructScheme') {
    (obj.controlConstructs || []).forEach(cc => convertObjectToDDI(element, cc));
  }

  if (elementName === 'd:Sequence') {
    [].concat(obj.controlConstructReference || []).forEach(ref =>
      addReference(element, 'd:ControlConstructReference', ref, typeOf(ref, 'ControlConstruct')));
  }
  if (elementName === 'd:QuestionConstruct') {
    addReference(element, 'r:QuestionReference', obj.questionReference, 'QuestionItem');
  }
  if (elementName === 'd:IfThenElse') {
    if (obj.ifCondition) {
      const ifEl = element.ele('d:IfCondition');
      const cmd = ifEl.ele('r:CommandCode').ele('r:Command');
      if (obj.ifCondition.programLanguage) {
        cmd.ele('r:ProgramLanguage', obj.ifCondition.programLanguage);
      }
      if (obj.ifCondition.command) {
        cmd.ele('r:CommandContent', obj.ifCondition.command);
      }
    }
    addReference(element, 'd:ThenConstructReference', obj.thenConstructReference, 'ControlConstruct');
  }
  if (elementName === 'd:StatementItem') {
    if (Array.isArray(obj.displayText)) {
      obj.displayText.forEach(t => {
        const dt = element.ele('d:DisplayText');
        dt.ele('d:LiteralText').ele('d:Text', t.value).att('xml:lang', t.lang);
      });
    }
  }

  return element;
}

function appendResponseDomain(parent, domain) {
  if (!domain || !domain.type) return;
  const type = domain.type;
  if (type === 'CodeDomain') {
    const el = parent.ele('d:CodeDomain');
    addReference(el, 'r:CodeListReference', domain.codeListReference, 'CodeList');
  } else if (type === 'NumericDomain') {
    const el = parent.ele('d:NumericDomain');
    const range = domain.numberRange;
    if (range && (range.low !== undefined || range.high !== undefined)) {
      const r = el.ele('r:NumberRange');
      if (range.low !== undefined) r.ele('r:Low', String(range.low));
      if (range.high !== undefined) r.ele('r:High', String(range.high));
    }
  } else if (type === 'TextDomain') {
    const el = parent.ele('d:TextDomain');
    if (domain.maxLength !== undefined) el.att('maxLength', String(domain.maxLength));
  } else if (type === 'DateTimeDomain') {
    const el = parent.ele('d:DateTimeDomain');
    el.ele('r:DateTypeCode', domain.dateTypeCode || 'Gregorian');
  }
}

function appendMemberArray(element, members, stubElementName, typeName) {
  if (!members || !Array.isArray(members)) return;
  // Skip when parent is a Group that uses reference members (handled separately)
  const parentName = element.name;
  if (
    parentName === 'c:ConceptGroup' ||
    parentName === 'l:VariableGroup' ||
    parentName === 'l:CodeListGroup' ||
    parentName === 'l:CategoryGroup' ||
    parentName === 'd:MeasurementGroup' ||
    parentName === 'c:UniverseGroup' ||
    parentName === 'r:OtherMaterialGroup' ||
    parentName === 'd:InstrumentGroup' ||
    parentName === 'g:Group'
  ) {
    return;
  }
  members.forEach(member => {
    if (isIdentifierOnly(member)) {
      // Mekong embeds full children in schemes; with Identifier-only JSON we emit a URN stub
      // of the child type (resolved payloads replace this with a full object).
      const stub = element.ele(stubElementName);
      if (member && member.isUniversallyUnique === true) {
        stub.att('isUniversallyUnique', 'true');
      }
      stub.ele('r:URN', urnOf(member));
    } else {
      convertObjectToDDI(element, {
        ...member,
        typeOfObject: member.typeOfObject || member.type || typeName
      });
    }
  });
}

function convertRepresentation(parent, representation) {
  if (!representation) return;

  addReference(parent, 'r:ProcessingInstructionReference', representation.processingInstructionReference, 'GenerationInstruction');

  if (representation.codeRepresentation) {
    const codeRep = parent.ele('r:CodeRepresentation');
    if (representation.codeRepresentation.recommendedDataType !== undefined) {
      codeRep.ele('r:RecommendedDataType', representation.codeRepresentation.recommendedDataType);
    }
    addReference(
      codeRep,
      'r:CodeListReference',
      representation.codeRepresentation.codeListReference || representation.codeRepresentation.codeList,
      'CodeList'
    );
  }

  if (representation.numericRepresentation) {
    const numRep = parent.ele('r:NumericRepresentation');
    if (representation.numericRepresentation.recommendedDataType !== undefined) {
      numRep.ele('r:RecommendedDataType', representation.numericRepresentation.recommendedDataType);
    }
    if (representation.numericRepresentation.numberRange) {
      const range = representation.numericRepresentation.numberRange;
      const rangeEle = numRep.ele('r:NumberRange');
      if (range.minimum !== undefined) {
        rangeEle.ele('r:Low', String(range.minimum)).att('isInclusive', 'true');
      }
      if (range.maximum !== undefined) {
        rangeEle.ele('r:High', String(range.maximum)).att('isInclusive', 'true');
      }
    }
  }

  if (representation.textRepresentation) {
    const textRep = parent.ele('r:TextRepresentation');
    if (representation.textRepresentation.maxLength !== undefined) {
      textRep.att('maxLength', String(representation.textRepresentation.maxLength));
    }
    if (representation.textRepresentation.recommendedDataType !== undefined) {
      textRep.ele('r:RecommendedDataType', representation.textRepresentation.recommendedDataType);
    }
  }

  const dateTime = representation.dateTimeRepresentation || representation.dateRepresentation;
  if (dateTime) {
    const dateRep = parent.ele('r:DateTimeRepresentation');
    // Mekong typically emits DateTypeCode=Gregorian; RecommendedDataType is optional
    if (dateTime.dateTypeCode !== undefined) {
      dateRep.ele('r:DateTypeCode', dateTime.dateTypeCode);
    } else if (!dateTime.recommendedDataType && !dateTime.format) {
      dateRep.ele('r:DateTypeCode', 'Gregorian');
    }
    if (dateTime.recommendedDataType !== undefined) {
      dateRep.ele('r:RecommendedDataType', dateTime.recommendedDataType);
    }
    if (dateTime.format) {
      dateRep.ele('r:Format', dateTime.format);
    }
  }

  // Managed representation references (Mekong)
  addReference(parent, 'r:NumericRepresentationReference', representation.numericRepresentationReference, 'ManagedNumericRepresentation');
  addReference(parent, 'r:TextRepresentationReference', representation.textRepresentationReference, 'ManagedTextRepresentation');
  addReference(parent, 'r:DateTimeRepresentationReference', representation.dateTimeRepresentationReference, 'ManagedDateTimeRepresentation');
}

function convertCodeToDDI(parent, code) {
  if (!code || typeof code !== 'object') return null;
  return convertObjectToDDI(parent, {
    ...code,
    typeOfObject: code.typeOfObject || code.type || 'Code'
  });
}

function getDDIElementName(obj) {
  if (!obj || typeof obj !== 'object') {
    return 'r:Item';
  }

  const type = obj.typeOfObject || obj.type;
  if (type) {
    switch (type) {
      case 'Variable': return 'l:Variable';
      case 'VariableGroup': return 'l:VariableGroup';
      case 'VariableScheme': return 'l:VariableScheme';
      case 'Concept': return 'c:Concept';
      case 'ConceptGroup': return 'c:ConceptGroup';
      case 'ConceptScheme': return 'c:ConceptScheme';
      case 'CodeList': return 'l:CodeList';
      case 'CodeListScheme': return 'l:CodeListScheme';
      case 'CategoryScheme': return 'l:CategoryScheme';
      case 'Category': return 'l:Category';
      case 'Code': return 'l:Code';
      case 'Universe': return 'c:Universe';
      case 'UniverseScheme': return 'c:UniverseScheme';
      case 'UniverseGroup': return 'c:UniverseGroup';
      case 'StudyUnit': return 's:StudyUnit';
      case 'Group': return 'g:Group';
      case 'CodeListGroup': return 'l:CodeListGroup';
      case 'PhysicalInstance': return 'pi:PhysicalInstance';
      case 'DataSet': return 'i:DataSet';
      case 'QuestionItem': return 'd:QuestionItem';
      case 'QuestionGrid': return 'd:QuestionGrid';
      case 'MeasurementItem': return 'd:MeasurementItem';
      case 'MeasurementScheme': return 'd:MeasurementScheme';
      case 'MeasurementGroup': return 'd:MeasurementGroup';
      case 'OtherMaterial': return 'r:OtherMaterial';
      case 'OtherMaterialScheme': return 'r:OtherMaterialScheme';
      case 'OtherMaterialGroup': return 'r:OtherMaterialGroup';
      case 'Instrument': return 'd:Instrument';
      case 'InstrumentScheme': return 'd:InstrumentScheme';
      case 'InstrumentGroup': return 'd:InstrumentGroup';
      case 'ControlConstructScheme': return 'd:ControlConstructScheme';
      case 'Sequence': return 'd:Sequence';
      case 'QuestionConstruct': return 'd:QuestionConstruct';
      case 'IfThenElse': return 'd:IfThenElse';
      case 'StatementItem': return 'd:StatementItem';
      case 'ComputationItem': return 'd:ComputationItem';
      case 'Loop': return 'd:Loop';
      case 'DataCollection': return 'd:DataCollection';
      default: break;
    }
  }

  // Structural inference (prefer explicit typeOfObject in mocks)
  if (obj.typeOfVariableGroup !== undefined || obj.variableReferences !== undefined) {
    return 'l:VariableGroup';
  }
  if (obj.codeListReferences !== undefined) {
    return 'l:CodeListGroup';
  }
  if (obj.studyUnitReferences !== undefined) {
    return 'g:Group';
  }
  if (obj.conceptReferences !== undefined) {
    return 'c:ConceptGroup';
  }
  if (obj.conceptGroups !== undefined) return 'c:ConceptScheme';
  if (obj.variableGroups !== undefined) return 'l:VariableScheme';
  if (obj.concepts !== undefined) return 'c:ConceptScheme';
  if (obj.variables !== undefined) return 'l:VariableScheme';
  if (obj.measurements !== undefined && (obj.typeOfObject === 'MeasurementScheme' || obj.measurementGroups !== undefined)) {
    return 'd:MeasurementScheme';
  }
  if (obj.universes !== undefined && (obj.typeOfObject === 'UniverseScheme' || obj.universeGroups !== undefined)) {
    return 'c:UniverseScheme';
  }
  if (obj.universeReferences !== undefined) {
    return 'c:UniverseGroup';
  }
  if (obj.instruments !== undefined && (obj.typeOfObject === 'InstrumentScheme' || obj.instrumentGroups !== undefined)) {
    return 'd:InstrumentScheme';
  }
  if (obj.instrumentReferences !== undefined) {
    return 'd:InstrumentGroup';
  }
  if (obj.otherMaterials !== undefined && (obj.typeOfObject === 'OtherMaterialScheme' || obj.otherMaterialGroups !== undefined)) {
    return 'r:OtherMaterialScheme';
  }
  if (obj.otherMaterialReferences !== undefined) {
    return 'r:OtherMaterialGroup';
  }
  if (obj.codeLists !== undefined) return 'l:CodeListScheme';
  if (obj.categories !== undefined) return 'l:CategoryScheme';
  if (obj.codes !== undefined) return 'l:CodeList';
  if (obj.value !== undefined && (obj.categoryReference !== undefined || obj.category !== undefined)) return 'l:Code';
  if (obj.subclassOfReference !== undefined || obj.subclassOf !== undefined) return 'c:Concept';
  if (obj.representation !== undefined || obj.conceptReference !== undefined || obj.sourceVariableReference !== undefined) {
    return 'l:Variable';
  }
  // Category: label without name
  if (obj.label && !obj.name && !obj.value && !obj.representation) return 'l:Category';
  // Concept vs Variable without representation: prefer Concept (Variables always carry representation in this profile)
  if (obj.name && obj.label && !obj.representation && !obj.codes && !obj.value) {
    return 'c:Concept';
  }

  return 'r:Item';
}

function getRootElementName() {
  return 'g:ResourcePackage';
}

module.exports = {
  convertToDDIXML,
  getRootElementName,
  flattenForResourcePackage,
  collectRefOnlySiblings,
  DDI_NAMESPACES
};
