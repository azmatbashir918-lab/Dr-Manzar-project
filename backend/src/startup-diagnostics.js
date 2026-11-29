// Log only application-owned messages and known error metadata. Driver messages,
// causes, stacks, URLs, database names and key/duplicate-record values are never serialized.
const details = new WeakMap();
const messages = new WeakMap();
const scopeDiagnostics = new WeakMap();
const identityDiagnostics = new WeakMap();
export const DATABASE_ROLES = new Set(['atlasAdmin','readWriteAnyDatabase','dbAdminAnyDatabase','readAnyDatabase','userAdminAnyDatabase','readWrite','read','dbOwner','root','clusterAdmin','backup','restore','clusterMonitor','enableSharding','dbAdmin','userAdmin']);
const tag = value => typeof value === 'string' && /^[a-f0-9]{16}$/.test(value) ? value : null;
const match = value => value === true ? true : value === false ? false : null;
export function safeDatabaseIdentity(value = {}) {
  return {
    userMatchesConnectionString:match(value.userMatchesConnectionString),
    userMatchesDriver:match(value.userMatchesDriver),
    driverMatchesConnectionString:match(value.driverMatchesConnectionString),
    configuredUserTag:tag(value.configuredUserTag),driverUserTag:tag(value.driverUserTag),
    authenticatedUserTags:(Array.isArray(value.authenticatedUserTags)?value.authenticatedUserTags:[]).slice(0,4).map(tag).filter(Boolean),
    assignedRoleCount:count(value.assignedRoleCount),
    roles:(Array.isArray(value.roles)?value.roles:[]).slice(0,20).map(role=>({
      name:DATABASE_ROLES.has(role.name)?role.name:'custom_or_unknown',tag:tag(role.tag),
      scope:['configured_database','authentication_database','other_database'].includes(role.scope)?role.scope:'other_database',databaseTag:tag(role.databaseTag),
    })),
    configuredDatabaseTag:tag(value.configuredDatabaseTag),selectedDatabaseTag:tag(value.selectedDatabaseTag),
    databaseMatchesConfigured:match(value.databaseMatchesConfigured),
    configuredTargetTag:tag(value.configuredTargetTag),driverTargetTag:tag(value.driverTargetTag),targetMatchesConfigured:match(value.targetMatchesConfigured),
    authenticationSourceTag:tag(value.authenticationSourceTag),replicaSetTag:tag(value.replicaSetTag),
    serverTags:(Array.isArray(value.serverTags)?value.serverTags:[]).slice(0,5).map(tag).filter(Boolean),
  };
}
export function attachDatabaseIdentity(error, identity) {identityDiagnostics.set(error,safeDatabaseIdentity(identity));return error;}

export const SCOPE_ACTIONS = new Set(('find insert update remove createCollection createIndex dropIndex collMod dropCollection listCollections listIndexes listSearchIndexes createSearchIndexes dropSearchIndex updateSearchIndex changeStream convertToCapped emptycapped killCursors planCacheRead collStats dbStats dbHash bypassDocumentValidation listSessions listOwnSessions getParameter useUUID listDatabases inprog killop enableProfiler bypassDefaultMaxTimeMS changeOwnPassword changeOwnCustomData grantRole revokeRole createUser updateUser dropUser createRole updateRole dropRole').split(' '));
const scopeReasons = new Set(['no_authenticated_users','privileges_not_returned','empty_privileges','database_mismatch','wildcard_database','missing_database','cluster_resource','any_resource','administrative_actions','invalid_actions']);
const resourceKinds = new Set(['configured_database','other_database','all_databases','cluster','any_resource','missing_database']);
const collectionKinds = new Set(['all_collections','specific_collection','not_applicable']);
const count = value => Number.isSafeInteger(value) && value >= 0 ? value : 0;
const labels = (values, allowed) => Array.isArray(values) ? [...new Set(values.filter(value => allowed.has(value)))] : [];
// Rebuild the diagnostic from fixed labels and counts; never spread an arbitrary server object.
export function attachScopeDiagnostics(error, diagnostic) {
  scopeDiagnostics.set(error, {
    authenticatedUserCount:count(diagnostic.authenticatedUserCount),
    privilegeCount:count(diagnostic.privilegeCount),
    failedConditions:labels(diagnostic.failedConditions,scopeReasons),
    rejectedPrivilegeCount:count(diagnostic.rejectedPrivilegeCount),
    rejectedPrivileges:(Array.isArray(diagnostic.rejectedPrivileges)?diagnostic.rejectedPrivileges:[]).slice(0,50).map(p=>({
      index:count(p.index),
      resourceKind:resourceKinds.has(p.resourceKind)?p.resourceKind:'missing_database',
      collectionKind:collectionKinds.has(p.collectionKind)?p.collectionKind:'not_applicable',
      databaseMatchesConfigured:p.databaseMatchesConfigured===true,
      failedConditions:labels(p.failedConditions,scopeReasons),
      actions:labels(p.actions,SCOPE_ACTIONS),
      unrecognizedActionCount:count(p.unrecognizedActionCount),
    })),
  });
  return error;
}
const types = new Set(['Error','TypeError','RangeError','SyntaxError','MongoServerError','MongoServerSelectionError','MongoNetworkError','MongoNetworkTimeoutError','MongoParseError','MongoTopologyClosedError','MongoCompatibilityError','MongoRuntimeError']);
const codes = new Set(['CONFIG_INVALID','DB_SCOPE_VIOLATION','DB_TOPOLOGY_UNSUPPORTED','EADDRINUSE','EADDRNOTAVAIL','EACCES','EPERM','ENOENT','ENOTFOUND','EAI_AGAIN','ECONNREFUSED','ETIMEDOUT','ECONNRESET','ERR_SOCKET_BAD_PORT','ERR_INVALID_ARG_VALUE','ERR_INVALID_ARG_TYPE','ERR_TLS_CERT_ALTNAME_INVALID','UNABLE_TO_VERIFY_LEAF_SIGNATURE','CERT_HAS_EXPIRED']);
export function startupFault(message, code = 'CONFIG_INVALID') {
  const error = Object.assign(new Error(message), {code});
  messages.set(error, message);return error;
}
export async function startupStep(step, operation, report = () => {}) {
  report({event:'startup_step',step,status:'started'});
  try { const result = await operation();report({event:'startup_step',step,status:'completed'});return result; }
  catch (cause) {
    const error = cause instanceof Error ? cause : new Error('Startup operation failed');
    if (!details.has(error)) details.set(error, {step});
    throw error;
  }
}
export function startupFailure(error) {
  const type = types.has(error?.name) ? error.name : 'Error';
  const code = Number.isInteger(error?.code) ? error.code : codes.has(error?.code) ? error.code : null;
  const step = details.get(error)?.step || 'startup';
  let message = messages.get(error);
  if (!message) {
    if ([18,8000].includes(code)) message = 'MongoDB rejected the operation; check authentication and Atlas command permissions.';
    else if (code === 13) message = 'MongoDB denied permission for this startup operation.';
    else if ([85,86].includes(code)) message = 'An existing MongoDB index conflicts with the required index definition; no existing index was removed.';
    else if (code === 11000) message = 'Existing records conflict with a required unique index; no records were removed.';
    else if (code === 'EADDRINUSE') message = 'The configured listener address or port is already in use.';
    else if (['EACCES','EPERM'].includes(code)) message = 'The process lacks permission for this startup operation.';
    else if (type === 'MongoServerSelectionError') message = 'MongoDB server selection failed; check Atlas network access, DNS, TLS and availability.';
    else if (step === 'configuration') message = 'Configuration could not be loaded; check required settings and local file permissions.';
    else if (step === 'mongodb_connect') message = 'MongoDB connection failed; check connection configuration, authentication, DNS and network access.';
    else if (step === 'mongodb_indexes') message = 'MongoDB index initialization failed; check existing indexes and database permissions.';
    else if (step === 'http_listen') message = 'The HTTP listener could not start; check HOST and Render PORT.';
    else message = 'The startup operation failed; inspect the reported step, error type and error code.';
  }
  const cause = error?.cause;
  const causeType = types.has(cause?.name) ? cause.name : undefined;
  const causeCode = Number.isInteger(cause?.code) ? cause.code : codes.has(cause?.code) ? cause.code : undefined;
  return {event:'startup_failed',step,errorType:type,errorCode:code,message,...(causeType?{causeType}:{}),...(causeCode!==undefined?{causeCode}:{}),...(scopeDiagnostics.has(error)?{databaseScope:scopeDiagnostics.get(error)}:{}),...(identityDiagnostics.has(error)?{databaseIdentity:identityDiagnostics.get(error)}:{})};
}
