/**
 * Every server action, by area. Import from "@/server/actions"; to read or
 * change one, open the file named here. Each of those files is "use server";
 * this one only passes them on.
 */
export {
  refreshSourcesAction,
  addNoteAction,
  deleteNoteAction,
  markAllReadAction,
  binOpportunityAction,
  unbinOpportunityAction,
  captureUrlAction,
  addOpportunityByHandAction,
} from "./research";
export {
  saveJobSettingsAction,
  refreshJobsAction,
  toggleJobStarAction,
  addJobNoteAction,
  deleteJobNoteAction,
} from "./jobs";
export {
  addTodoAction,
  toggleTodoDoneAction,
  saveTodoAction,
  snoozeTodoAction,
  archiveTodoAction,
  deleteTodoAction,
  saveScratchAction,
} from "./todo";
export {
  refreshEventsAction,
  saveEventSettingsAction,
  setEventDismissedAction,
  toggleEventStarAction,
} from "./events";
export {
  startApplicationFromJobAction,
  startApplicationFromOpportunityAction,
  updateRequirementAction,
  setApplicationStatusAction,
  addProjectApplicationAction,
  takeSnapshotAction,
  addRequirementAction,
  deleteRequirementAction,
  saveAnswerAction,
  deleteAnswerAction,
  insertAnswerAction,
  deleteApplicationAction,
} from "./applications";
export {
  createProjectAction,
  updateProjectAction,
  deleteProjectAction,
  projectDeletionImpactAction,
  uploadFileAction,
  deleteFileAction,
  attachBankFileAction,
  keepInBankAction,
  addSubmissionAction,
  deleteSubmissionAction,
  updateSubmissionAction,
  linkOpportunityAction,
  unlinkOpportunityAction,
  fetchProjectFilmDetailsAction,
  saveCastCrewAction,
  importImdbCreditsAction,
  renameProjectAction,
} from "./projects";
export {
  setLookAction,
  setThemeAction,
  saveCelebrationAction,
  saveFormatSettingsAction,
  acknowledgeDisclaimerAction,
  saveDeviceNameAction,
  saveSyncSettingsAction,
  syncNowAction,
  openPrivacySettingsAction,
  saveNotificationSettingsAction,
  saveUpdateSettingsAction,
} from "./settings";
export {
  importFromDocumentsAction,
  importChosenFilesAction,
  fetchFilmFreewayDetailsAction,
  startFilmFreewaySheetAction,
  importShareFileAction,
  openDocumentsFolderAction,
} from "./imports";
export {
  setAiSettingsAction,
  saveAiKeyAction,
  draftAnswerAction,
  checkApplicationAction,
} from "./ai";
export {
  focusStartAction,
  focusStartJobAction,
  focusEventPlannedAction,
  focusCompleteStepAction,
  focusMarkSentAction,
  focusSnoozeAction,
  focusDismissAction,
  focusAddDeadlineAction,
  saveFocusSettingsAction,
} from "./focus";
export {
  saveProfileAction,
  saveProfileSettingsAction,
  skipSetupAction,
  loadSampleDataAction,
  clearSampleDataAction,
} from "./profile";

export {
  startBackupAction,
  saveBackupSettingsAction,
  startRestoreAction,
  openBackupFolderAction,
} from "./backup";
export {
  startSharingAction,
  startSharingMailboxAction,
  startSharingCodeAction,
  newShareCodeAction,
  joinByCodeAction,
  revealSharedFolderAction,
  joinSharedProjectAction,
  dismissInviteAction,
  restoreInviteAction,
  syncSharedNowAction,
  stopSharingAction,
  resolveSharedConflictAction,
} from "./shared";
export {
  markActivitySeenAction,
  removeActivityEntryAction,
  clearActivityAction,
  restoreChangeAction,
  syncSharedAllAction,
  saveActivityNameAction,
} from "./activity";
