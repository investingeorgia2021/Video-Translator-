import {
  getTargetLanguageSpec,
  type StorageMode,
  type TargetLanguageCode,
  type UiLanguageCode,
  type UserPlan,
  type WorkspaceView,
} from '../shared/dubsync';

export interface UiDictionary {
  brandSub: string;
  views: Record<WorkspaceView, string>;
  common: {
    collapse: string;
    expand: string;
    clear: string;
    delete: string;
    cancel: string;
    save: string;
    saving: string;
    refresh: string;
    open: string;
    all: string;
    choose: string;
    upload: string;
    cloud: string;
    local: string;
    session: string;
    segments: string;
    channels: string;
    minutes: string;
    videos: string;
    free: string;
    active: string;
    shown: string;
  };
  errorBoundary: {
    title: string;
    fallbackMsg: string;
    reloadBtn: string;
  };
  nav: {
    videoShort: string;
    audioShort: string;
    projectsShort: string;
    channelsShort: string;
    menuShort: string;
    videoStudio: string;
    audioStudio: string;
    projectsArchive: string;
    channelsImport: string;
    billingQuota: string;
    adminPanel: string;
    collapsePanel: string;
    expandPanel: string;
    openMenu: string;
    closeMenu: string;
  };
  header: {
    videoTab: string;
    audioTab: string;
    newProject: string;
    saveProject: string;
    saving: string;
    storageMode: string;
    storageLabels: Record<StorageMode, string>;
    storageShort: Record<StorageMode, string>;
    storageCloudHint: string;
    dayMode: string;
    nightMode: string;
    uiLanguage: string;
    dubbingLanguage: string;
    signIn: string;
    signOut: string;
    switchAccount: string;
    signingIn: string;
    signingOut: string;
    switchingAccount: string;
    signInOtherAccount: string;
    openInNewTab: string;
    retrySignIn: string;
    redirectSignIn: string;
    copyDomain: string;
    domainCopied: string;
    continueLocal: string;
    authModalTitle: string;
    authModalDesc: string;
    authSignedInToast: string;
    authSwitchedToast: string;
    authSignedOutToast: string;
    profileSyncWarning: string;
    iframeAuthHint: string;
    guestUser: string;
    adminBadge: string;
    quotaUsed: string;
    renderingLive: string;
    processingLive: string;
    openActiveJob: string;
  };
  plans: Record<UserPlan, string>;
  studioTabs: {
    source: string;
    editor: string;
    mixer: string;
    export: string;
    collapseAll: string;
    expandAll: string;
  };
  dubbing: {
    targetLangLabel: string;
    targetLangHintVideo: string;
    targetLangHintAudio: string;
    translateBtn: string;
    translatingBtn: string;
    translatedToast: string;
    newProjectToastVideo: string;
    newProjectToastAudio: string;
    themeDayToast: string;
    themeNightToast: string;
  };
  source: {
    title: string;
    subtitle: string;
    activeSource: string;
    clickToExpand: string;
    tabJson: string;
    tabAi: string;
    tabAudioOnly: string;
    videoUrlLabel: string;
    videoUrlPlaceholder: string;
    orUploadLocal: string;
    dropzoneTitle: string;
    dropzoneHint: string;
    cookiesToggle: string;
    cookiesEmpty: string;
    jsonLabel: string;
    copyPrompt: string;
    promptCopied: string;
    uploadJson: string;
    sample: string;
    autoRenderLabel: string;
    prepareBtn: string;
    prepareAiBtn: string;
    geminiMissing: string;
    sourceLangLabel: string;
    modelLabel: string;
    aiInfoHint: string;
    logsTitle: string;
    readyVideo: string;
    missingVideo: string;
    readyJson: string;
    missingJson: string;
    invalidJson: string;
    readyGemini: string;
    missingGemini: string;
    checkingServer: string;
    switchToReadyJson: string;
    insertSampleQuick: string;
  };
  editor: {
    title: string;
    subtitle: string;
    newSegment: string;
    videoLoading: string;
    subtitlePlaceholder: string;
    subtitleTopHint: string;
    posBelow: string;
    posTop: string;
    fit: string;
    tight: string;
    overflow: string;
    digits: string;
    shiftAllLabel: string;
    digitsWarning: string;
    searchPlaceholder: string;
    allToCh1: string;
    dialogueAlt: string;
    emptyFiltered: string;
    originalLabel: string;
    translatedLabel: string;
    ttsLabel: string;
    splitTitle: string;
    deleteTitle: string;
  };
  mixer: {
    title: string;
    subtitle: string;
    channelsTitle: string;
    addChannel: string;
    previewVoice: string;
    audioMixTitle: string;
    mixKeepMusic: string;
    mixKeepMusicDesc: string;
    mixPureDub: string;
    mixPureDubDesc: string;
    mixCustomAi: string;
    mixCustomAiDesc: string;
    bgUploaded: string;
    bgNotUploaded: string;
    uploadAudio: string;
    replicateActive: string;
    replicateInactive: string;
    bgVolumeLabel: string;
    vocalSuppressionLabel: string;
    suppressionStrong: string;
    suppressionMed: string;
    suppressionSoft: string;
    signalChainLabel: string;
    maxSpeedLabel: string;
    strictSyncLabel: string;
    embedSubtitlesLabel: string;
    renderBtn: string;
    renderingBtn: string;
  };
  result: {
    title: string;
    subtitle: string;
    readySummaryPrefix: string;
    placedLabel: string;
    avgShiftLabel: string;
    maxSpeedLabel: string;
    qualityLabel: string;
    qualityValue: string;
    qualityCopy: string;
    qualityTranscoded: string;
    abCompareLabel: string;
    abDubbed: string;
    abOriginal: string;
    playerFallbackLoading: string;
    playerErrorTitle: string;
    playerErrorHint: string;
    playerRetryBtn: string;
    downloadsTitle: string;
    dlMp4: string;
    dlMp4WithSubs: string;
    dlMp4NoSubs: string;
    dlMp4Preparing: string;
    dlMp4SubsNote: string;
    dlMp3: string;
    dlWav: string;
    dlBg: string;
    dlSrt: string;
    dlJson: string;
    auditTitle: string;
    colOrig: string;
    colActual: string;
    colShift: string;
    colSpeed: string;
    colEngine: string;
    colText: string;
  };
  audioStudio: {
    title: string;
    subtitle: string;
    projectTitlePlaceholder: string;
    copyPrompt: string;
    promptCopied: string;
    uploadJson: string;
    sampleBtn: string;
    timingSequential: string;
    timingTimecoded: string;
    generateBtn: string;
    generatingBtn: string;
    readyToast: string;
    dlMp3: string;
    dlWav: string;
    dlSrt: string;
    dlJson: string;
  };
  projects: {
    title: string;
    descCloud: string;
    descLocal: string;
    descSession: string;
    clearLocal: string;
    newProject: string;
    searchPlaceholder: string;
    statusDraft: string;
    statusReady: string;
    statusCompleted: string;
    emptyTitle: string;
    emptyDesc: string;
    goToStudio: string;
    speakerChannels: string;
  };
  channels: {
    title: string;
    subtitle: string;
    urlPlaceholder: string;
    scanBtn: string;
    scanningBtn: string;
    foundVideos: string;
    filterPlaceholder: string;
    savedBadge: string;
    saveChannelBtn: string;
    emptyVideos: string;
    openInStudio: string;
    savedChannelsTitle: string;
    savedDescSession: string;
    savedDescNormal: string;
    channelUnit: string;
    emptySaved: string;
    viewVideosBtn: string;
    webChannel: string;
  };
  billing: {
    title: string;
    subtitle: string;
    signInSync: string;
    activePlan: string;
    usedMinutes: string;
    renderedVideos: string;
    reqSent: string;
    monthlyQuota: string;
    speakerChannels: string;
    projectsArchive: string;
    currentPlanBtn: string;
    basePlanBtn: string;
    signInActivate: string;
    requestUpgradeSuffix: string;
    reqDrawerTitle: string;
    reqDrawerDesc: string;
    reqNotePlaceholder: string;
    sendReqBtn: string;
    sendingReqBtn: string;
    historyTitle: string;
    statusPending: string;
    statusApproved: string;
    statusRejected: string;
  };
  admin: {
    title: string;
    subtitle: string;
    kpiUsers: string;
    kpiPaid: string;
    kpiPending: string;
    kpiRenders: string;
    requestsTitle: string;
    activeUnit: string;
    emptyRequests: string;
    approveBtn: string;
    rejectBtn: string;
    usersTitle: string;
    searchPlaceholder: string;
    colUser: string;
    colPlan: string;
    colRole: string;
    colUsage: string;
    colAction: string;
    roleUser: string;
    roleAdmin: string;
    resetQuotaBtn: string;
    configTitle: string;
    configSubtitle: string;
    starterLimit: string;
    proLimit: string;
    agencyLimit: string;
    announcementLabel: string;
    announcementPlaceholder: string;
    announcementToggle: string;
    saveConfigBtn: string;
    userUpdatedMsg: string;
    reqApprovedMsg: string;
    reqRejectedMsg: string;
    configSavedMsg: string;
  };
  sessionBanner: {
    title: string;
    description: string;
    verifyRetryBtn: string;
    verifyOnlyBtn: string;
    verifyingBtn: string;
    openFullTabBtn: string;
    reloadBtn: string;
    dismissLabel: string;
    restoredToast: string;
    restoredRetryingToast: string;
    stillBlockedToast: string;
  };
}

export const UI_TRANSLATIONS: Record<UiLanguageCode, UiDictionary> = {
  ka: {
    brandSub: 'დუბლირების სტუდია',
    views: {
      studio: 'ვიდეო სტუდია',
      audio_studio: 'აუდიო სტუდია',
      projects: 'პროექტების არქივი',
      channels: 'არხების იმპორტი',
      billing: 'ტარიფები და კვოტა',
      admin: 'ადმინ პანელი',
    },
    common: {
      collapse: 'ჩაკეცვა',
      expand: 'გაშლა',
      clear: 'გასუფთავება',
      delete: 'წაშლა',
      cancel: 'გაუქმება',
      save: 'შენახვა',
      saving: 'ინახება...',
      refresh: 'განახლება',
      open: 'გახსნა',
      all: 'ყველა',
      choose: 'არჩევა',
      upload: 'ატვირთვა',
      cloud: 'ღრუბელი',
      local: 'ლოკალური',
      session: 'სესია',
      segments: 'სეგმენტი',
      channels: 'არხი',
      minutes: 'წთ',
      videos: 'ვიდეო',
      free: 'უფასო',
      active: 'აქტიური',
      shown: 'ნაჩვენებია',
    },
    errorBoundary: {
      title: 'სტუდიის დროებითი შეფერხება',
      fallbackMsg: 'დაფიქსირდა მოულოდნელი შეცდომა. გთხოვთ განაახლოთ გვერდი.',
      reloadBtn: 'აპლიკაციის განახლება',
    },
    sessionBanner: {
      title: 'საჭიროა პრევიუს სესიის გადამოწმება (Cookie check)',
      description:
        'ჩაშენებულ ფანჯარაში ბრაუზერმა დროებით შეზღუდა ან განაახლა სესიის Cookie. თქვენი არჩეული ვიდეო და JSON შენახულია — სცადეთ ხელახლა ან გახსენით აპლიკაცია სრულ ჩანართში.',
      verifyRetryBtn: 'შემოწმება და გაგრძელება',
      verifyOnlyBtn: 'სესიის შემოწმება',
      verifyingBtn: 'მოწმდება...',
      openFullTabBtn: 'გახსნა სრულ ჩანართში',
      reloadBtn: 'განახლება',
      dismissLabel: 'დახურვა',
      restoredToast: 'სესია აღდგა — შეგიძლიათ მუშაობის გაგრძელება.',
      restoredRetryingToast: 'სესია აღდგა — ვიდეოს მომზადება ავტომატურად გრძელდება...',
      stillBlockedToast:
        'ჩაშენებულ პრევიუში Cookie კვლავ შეზღუდულია. დააჭირეთ „გახსნა სრულ ჩანართში“.',
    },
    nav: {
      videoShort: 'ვიდეო',
      audioShort: 'აუდიო',
      projectsShort: 'არქივი',
      channelsShort: 'არხები',
      menuShort: 'მენიუ',
      videoStudio: 'ვიდეო სტუდია (MP4)',
      audioStudio: 'აუდიო სტუდია (JSON)',
      projectsArchive: 'პროექტების არქივი',
      channelsImport: 'არხების იმპორტი',
      billingQuota: 'ტარიფები და კვოტა',
      adminPanel: 'ადმინ პანელი',
      collapsePanel: 'პანელის ჩაკეცვა',
      expandPanel: 'პანელის გაშლა',
      openMenu: 'ნავიგაციის გახსნა',
      closeMenu: 'მენიუს დახურვა',
    },
    header: {
      videoTab: 'ვიდეო',
      audioTab: 'აუდიო',
      newProject: 'ახალი',
      saveProject: 'შენახვა',
      saving: 'ინახება...',
      storageMode: 'შენახვის რეჟიმი',
      storageLabels: {
        cloud: 'ღრუბელი (Firebase)',
        local: 'ლოკალური საცავი',
        session: 'მხოლოდ სესია',
      },
      storageShort: {
        cloud: 'ღრუბელი',
        local: 'ლოკალ.',
        session: 'სესია',
      },
      storageCloudHint: 'ღრუბლოვანი შენახვისთვის გაიარეთ Google ავტორიზაცია',
      dayMode: 'დღის რეჟიმი',
      nightMode: 'ღამის რეჟიმი',
      uiLanguage: 'ინტერფეისის ენა',
      dubbingLanguage: 'თარგმნის / გახმოვანების ენა',
      signIn: 'შესვლა',
      signOut: 'გასვლა',
      switchAccount: 'ანგარიშის შეცვლა',
      signingIn: 'შესვლა...',
      signingOut: 'გასვლა...',
      switchingAccount: 'ანგარიშის არჩევა...',
      signInOtherAccount: 'სხვა ანგარიშით შესვლა',
      openInNewTab: 'ცალკე ტაბში გახსნა',
      retrySignIn: 'თავიდან ცდა (Popup)',
      redirectSignIn: 'Redirect შესვლა',
      copyDomain: 'დომენის კოპირება',
      domainCopied: 'დომენი დაკოპირდა',
      continueLocal: 'ლოკალურად გაგრძელება',
      authModalTitle: 'Google ანგარიშში შესვლა',
      authModalDesc: 'აირჩიეთ სასურველი შესვლის მეთოდი. თუ ბრაუზერი Popup ფანჯარას ბლოკავს, გამოიყენეთ Redirect შესვლა.',
      authSignedInToast: 'ავტორიზაცია წარმატებულია — ღრუბლოვანი სინქრონიზაცია ჩაირთო.',
      authSwitchedToast: 'ანგარიში წარმატებით შეიცვალა.',
      authSignedOutToast: 'ანგარიშიდან გამოხვედით. ახლა შეგიძლიათ შეხვიდეთ სხვა ანგარიშით.',
      profileSyncWarning: 'სესია აქტიურია, მაგრამ ღრუბლოვანი პროფილი დროებით ვერ დასინქრონდა.',
      iframeAuthHint: 'პრევიუ ფანჯარაში თუ Google იბლოკება, გახსენით აპი ცალკე ტაბში.',
      guestUser: 'სტუმარი',
      adminBadge: 'ადმინი',
      quotaUsed: 'ამ თვის რენდერები',
      renderingLive: 'გახმოვანება',
      processingLive: 'დამუშავება',
      openActiveJob: 'აქტიურ რენდერზე გადასვლა',
    },
    plans: {
      free: 'Starter უფასო',
      pro: 'Studio Pro',
      agency: 'Agency VIP',
    },
    studioTabs: {
      source: 'წყარო',
      editor: 'რედაქტორი',
      mixer: 'მიქშერი',
      export: 'ექსპორტი',
      collapseAll: 'ყველას ჩაკეცვა',
      expandAll: 'ყველას გაშლა',
    },
    dubbing: {
      targetLangLabel: 'თარგმნისა და გახმოვანების სამიზნე ენა',
      targetLangHintVideo: 'აირჩიეთ რომელ ენაზე ითარგმნოს და გახმოვანდეს ვიდეო (უფასო Edge Neural + 8 პერსონაჟი)',
      targetLangHintAudio: 'აირჩიეთ გახმოვანების ენა; შეგიძლიათ ტექსტის ავტო-თარგმნაც 1 დაჭერით',
      translateBtn: 'თარგმნა არჩეულ ენაზე',
      translatingBtn: 'ითარგმნება...',
      translatedToast: 'სეგმენტები წარმატებით ითარგმნა არჩეულ ენაზე.',
      newProjectToastVideo: 'ვიდეო სტუდია მზადაა ახალი პროექტისთვის.',
      newProjectToastAudio: 'აუდიო სტუდია მზადაა ახალი პროექტისთვის.',
      themeDayToast: 'ჩართულია დღის პრემიუმ რეჟიმი.',
      themeNightToast: 'ჩართულია ღამის VIP რეჟიმი.',
    },
    source: {
      title: 'ვიდეო და თარგმანის წყარო',
      subtitle: 'ატვირთეთ ვიდეო ან მიუთითეთ ბმული და ჩასვით Gemini-ს ჩატში მომზადებული JSON (100% უფასო) ან ჩართეთ ავტომატური AI ანალიზი.',
      activeSource: 'აქტიური წყარო',
      clickToExpand: 'დააჭირეთ გასაშლელად',
      tabJson: 'მზა JSON — Gemini-ს ჩატიდან (უფასო)',
      tabAi: 'ავტომატური AI თარგმნა (Gemini API)',
      tabAudioOnly: 'მხოლოდ JSON → უფასო აუდიო (ვიდეოს გარეშე)',
      videoUrlLabel: 'ვიდეოს ბმული (YouTube, TikTok, Instagram, Facebook ან პირდაპირი MP4)',
      videoUrlPlaceholder: 'https://example.com/video.mp4 ან სოც. ქსელის ბმული',
      orUploadLocal: 'ან ატვირთეთ ლოკალური ვიდეო',
      dropzoneTitle: 'გადმოათრიეთ ვიდეო აქ ან დააჭირეთ ასარჩევად',
      dropzoneHint: 'MP4 · MOV · WEBM · MKV · მაქს. 500 მბ',
      cookiesToggle: 'დამატებითი cookies.txt (თუ სოციალური პლატფორმა ბლოკავს ბმულს)',
      cookiesEmpty: 'არჩეული არ არის (იშლება გადმოწერისთანავე)',
      jsonLabel: 'ჩასვი Gemini-ს ჩატში გამზადებული JSON',
      copyPrompt: 'Gemini-ს პრომპტი',
      promptCopied: 'პრომპტი დაკოპირდა',
      uploadJson: 'ატვირთე .JSON',
      sample: 'ნიმუში',
      autoRenderLabel: 'ავტომატურად დაიწყოს გახმოვანება და MP4 აწყობა',
      prepareBtn: 'ვიდეოს მომზადება და სეგმენტების ჩატვირთვა',
      prepareAiBtn: 'AI ტრანსკრიფცია და თარგმნა',
      geminiMissing: 'სერვერზე GEMINI_API_KEY არ არის დაყენებული. ავტომატური AI ტრანსკრიფციისთვის დაამატეთ გასაღები სერვერზე, ან გამოიყენეთ უფასო „მზა JSON“ რეჟიმი.',
      sourceLangLabel: 'ორიგინალი ვიდეოს ენა',
      modelLabel: 'Gemini AI მოდელი',
      aiInfoHint: 'სერვერი გადმოწერს ვიდეოს, გაგზავნის Gemini AI-ში სრული ტაიმკოდებით ტრანსკრიფციისთვის და თარგმნის არჩეულ სამიზნე ენაზე.',
      logsTitle: 'დამუშავების მიმდინარეობა',
      readyVideo: 'ვიდეო მზადაა',
      missingVideo: 'აკლია ვიდეო ან ბმული',
      readyJson: 'JSON სეგმენტები მზადაა',
      missingJson: 'ჩასვით ან ატვირთეთ სეგმენტების JSON',
      invalidJson: 'გაასწორეთ JSON ფორმატი',
      readyGemini: 'AI სერვერი მზადაა',
      missingGemini: 'სერვერზე აკლია GEMINI_API_KEY',
      checkingServer: 'სერვერის შემოწმება...',
      switchToReadyJson: 'მზა JSON-ზე გადასვლა (უფასო)',
      insertSampleQuick: 'ნიმუშის ჩასმა',
    },
    editor: {
      title: 'სინქრონიზაციის სტუდია და რედაქტორი',
      subtitle: 'შეამოწმეთ ფრაზების დროითი შესაბამისობა ვიდეოსთან, გამოიყენეთ სწრაფი ფილტრები ან გლობალური წანაცვლება.',
      newSegment: 'ახალი სეგმენტი',
      videoLoading: 'ვიდეო პრევიუ იტვირთება...',
      subtitlePlaceholder: 'სუბტიტრი გამოჩნდება დაკვრისას...',
      subtitleTopHint: 'სუბტიტრი ნაჩვენებია კადრის ზედა კიდეში',
      posBelow: 'ქვემოთ',
      posTop: 'ზემოთ',
      fit: 'ჯდება',
      tight: 'მჭიდრო',
      overflow: 'გადაჭარბება',
      digits: 'ციფრებით',
      shiftAllLabel: 'ყველა თაიმკოდის წანაცვლება:',
      digitsWarning: 'სეგმენტში ნაპოვნია ციფრები — ბუნებრივი წარმოთქმისთვის სჯობს სიტყვიერად ჩაწერა tts_text ველში.',
      searchPlaceholder: 'ძებნა (#, თარგმანი, ორიგინალი)...',
      allToCh1: 'ყველა → არხი 1',
      dialogueAlt: 'დიალოგი 1↔2',
      emptyFiltered: 'არჩეული ფილტრით სეგმენტები არ მოიძებნა.',
      originalLabel: 'ორიგინალი ტექსტი',
      translatedLabel: 'თარგმნილი სუბტიტრი',
      ttsLabel: 'TTS გასახმოვანებელი ტექსტი',
      splitTitle: 'სეგმენტის გაყოფა',
      deleteTitle: 'სეგმენტის წაშლა',
    },
    mixer: {
      title: 'მრავალხმიანი TTS მიქშერი და მასტერინგი',
      subtitle: 'მართეთ პერსონაჟების ხმები (8 პროფილი), ფონური მუსიკის ბალანსი და დაიწყეთ საბოლოო MP4 რენდერი.',
      channelsTitle: 'დიქტორების არხები',
      addChannel: 'არხის დამატება',
      previewVoice: 'ხმის ტესტი',
      audioMixTitle: 'ფონური მუსიკა და ვოკალის გამოყოფა',
      mixKeepMusic: 'მუსიკის შენარჩუნება + ვოკალის ჩახშობა (უფასო FFmpeg)',
      mixKeepMusicDesc: 'სტერეო ფაზის გაუქმება და დინამიკური ducking — საუკეთესო უფასო ბალანსი.',
      mixPureDub: 'მხოლოდ სუფთა დუბლირება (ორიგინალის გარეშე)',
      mixPureDubDesc: 'ორიგინალი აუდიო სრულად იშლება და ვიდეოში ისმის მხოლოდ სუფთა გახმოვანება.',
      mixCustomAi: 'მზა ინსტრუმენტალის ატვირთვა / AI Demucs',
      mixCustomAiDesc: 'ატვირთეთ სუფთა ფონური მუსიკა ან გამოიყენეთ სერვერული AI Demucs.',
      bgUploaded: 'ინსტრუმენტალი ატვირთულია',
      bgNotUploaded: 'ინსტრუმენტალი არ არის ატვირთული',
      uploadAudio: 'აუდიოს ატვირთვა',
      replicateActive: 'Replicate AI Demucs აქტიურია სერვერზე (უსაფრთხო სერვერული გასაღებით).',
      replicateInactive: 'AI Demucs სერვერზე გამორთულია — ატვირთეთ ინსტრუმენტალი ან გამოიყენეთ უფასო FFmpeg ფილტრი.',
      bgVolumeLabel: 'ფონური მუსიკის ხმა',
      vocalSuppressionLabel: 'ორიგინალი ვოკალის ჩახშობა',
      suppressionStrong: 'ძლიერი ჩახშობა',
      suppressionMed: 'საშუალო',
      suppressionSoft: 'რბილი',
      signalChainLabel: 'აუდიო ჯაჭვი:',
      maxSpeedLabel: 'მაქს. ავტო-აჩქარება',
      strictSyncLabel: 'მკაცრი სინქრონიზაცია (დრიფტის გარეშე)',
      embedSubtitlesLabel: 'სუბტიტრების გენერაცია (WebVTT + .SRT)',
      renderBtn: 'გახმოვანება და MP4 აწყობა',
      renderingBtn: 'მიმდინარეობს გახმოვანება...',
    },
    result: {
      title: 'მზა დუბლირებული ვიდეო და ფაილები',
      subtitle: 'ორიგინალი საუბარი სრულად ჩანაცვლებულია სინქრონიზებული გახმოვანებით. შეადარეთ A/B რეჟიმში და ჩამოტვირთეთ ფაილები.',
      readySummaryPrefix: 'მზადაა ჩამოსატვირთად',
      placedLabel: 'განთავსებული ფრაზა',
      avgShiftLabel: 'საშუალო სინქრონის გადახრა',
      maxSpeedLabel: 'მაქს. გამოყენებული აჩქარება',
      qualityLabel: 'ვიდეოს ხარისხი',
      qualityValue: '100% უდანაკარგო (H.264 Copy)',
      qualityCopy: '100% უდანაკარგო (H.264 Copy)',
      qualityTranscoded: 'H.264 (ბრაუზერისთვის ოპტიმიზებული)',
      abCompareLabel: 'A/B მყისიერი შედარება (იმავე წამზე):',
      abDubbed: 'დუბლირებული',
      abOriginal: 'ორიგინალი',
      playerFallbackLoading: 'მიმდინარეობს ვიდეოს ჩატვირთვა დაცული არხით (Blob)...',
      playerErrorTitle: 'ბრაუზერის ფლეერმა ვიდეო ვერ გახსნა',
      playerErrorHint: 'სცადეთ ხელახლა ჩატვირთვა ან ჩამოტვირთეთ მზა MP4 ფაილი მარჯვენა ღილაკით.',
      playerRetryBtn: 'ხელახლა ჩატვირთვა',
      downloadsTitle: 'მასტერ-ფაილების ჩამოტვირთვა',
      dlMp4: 'საბოლოო დუბლირებული ვიდეო (.MP4)',
      dlMp4WithSubs: 'ჩამოტვირთვა წარწერებით (.MP4)',
      dlMp4NoSubs: 'ჩამოტვირთვა წარწერების გარეშე (.MP4)',
      dlMp4Preparing: 'სუბტიტრების ჩაშენება...',
      dlMp4SubsNote: 'გამორთვადი სუბტიტრების ტრეკით (mov_text) — მხარდაჭერილ პლეერებში ჩართვა/გამორთვა შესაძლებელია.',
      dlMp3: 'მხოლოდ გახმოვანების აუდიო (.MP3)',
      dlWav: 'უდანაკარგო აუდიო (.WAV)',
      dlBg: 'ამოღებული ფონური მუსიკა (.MP3)',
      dlSrt: 'სუბტიტრები (.SRT)',
      dlJson: 'სინქრონიზაციის ანგარიში (.JSON)',
      auditTitle: 'სინქრონიზაციის სიზუსტის აუდიტი',
      colOrig: 'ორიგინალი (start–end)',
      colActual: 'რეალური (start–end)',
      colShift: 'წანაცვლება',
      colSpeed: 'აჩქარება',
      colEngine: 'ხმის ძრავი',
      colText: 'ტექსტი',
    },
    audioStudio: {
      title: 'JSON → სრულყოფილი აუდიო სტუდია (ვიდეოს გარეშე)',
      subtitle: 'ჩასვით ნებისმიერი JSON ტექსტი, აირჩიეთ ენა და 8 პერსონაჟის ხმა — სერვერი სწრაფად ააწყობს MP3, WAV და SRT ფაილებს.',
      projectTitlePlaceholder: 'პროექტის სათაური...',
      copyPrompt: 'Gemini-ს პრომპტი',
      promptCopied: 'დაკოპირდა',
      uploadJson: 'ატვირთე .JSON',
      sampleBtn: 'ნიმუში',
      timingSequential: 'მიმდევრობითი (პაუზებით)',
      timingTimecoded: 'ტაიმკოდებით (ზუსტი დრო)',
      generateBtn: 'უფასო აუდიოს გენერაცია (MP3 + WAV)',
      generatingBtn: 'მიმდინარეობს აუდიოს აწყობა...',
      readyToast: 'აუდიო მასტერი (MP3 + WAV) მზადაა!',
      dlMp3: 'ჩამოტვირთე აუდიო (.MP3)',
      dlWav: 'უდანაკარგო მასტერი (.WAV)',
      dlSrt: 'სუბტიტრები (.SRT)',
      dlJson: 'ტაიმკოდების რეპორტი (.JSON)',
    },
    projects: {
      title: 'პროექტების არქივი',
      descCloud: 'თქვენი დუბლირების პროექტები სინქრონიზებულია ღრუბელში (Firestore).',
      descLocal: 'პროექტები ინახება ლოკალურად თქვენს ბრაუზერში (ანგარიშის გარეშე).',
      descSession: 'აქტიურია სესიური რეჟიმი — ახალი პროექტები დისკზე ან ღრუბელში არ ინახება.',
      clearLocal: 'ლოკალურის გასუფთავება',
      newProject: 'ახალი პროექტი',
      searchPlaceholder: 'პროექტის ძებნა...',
      statusDraft: 'დრაფტი',
      statusReady: 'მზადაა რენდერისთვის',
      statusCompleted: 'დასრულებული',
      emptyTitle: 'შენახული პროექტები ჯერ არ არის',
      emptyDesc: 'როდესაც სტუდიაში ჩატვირთავთ სეგმენტებს ან დაასრულებთ რენდერს, დააჭირეთ „შენახვა“ — ყველა თარგმანი, ტაიმკოდი და მიქშერი შეინახება აქ.',
      goToStudio: 'სტუდიაში გადასვლა',
      speakerChannels: 'დიქტორის არხი',
    },
    channels: {
      title: 'YouTube და სოციალური არხების იმპორტი',
      subtitle: 'ჩასვით YouTube არხის, ფლეილისტის ან ვიდეო-გვერდის ბმული — სერვერი სწრაფად წაიკითხავს ვიდეოების სიას და 1 კლიკით გახსნის სტუდიაში.',
      urlPlaceholder: 'https://www.youtube.com/@ChannelName/videos ან ფლეილისტის ბმული',
      scanBtn: 'არხის სკანირება',
      scanningBtn: 'სკანირება...',
      foundVideos: 'ნაპოვნია',
      filterPlaceholder: 'ვიდეოს ფილტრი...',
      savedBadge: 'შენახულია',
      saveChannelBtn: 'არხის შენახვა',
      emptyVideos: 'ამ არხზე ან ფილტრით ვიდეოები ვერ მოიძებნა.',
      openInStudio: 'სტუდიაში გახსნა',
      savedChannelsTitle: 'შენახული არხები',
      savedDescSession: 'სესიურ რეჟიმში არხები არ ინახება. შესანახად აირჩიეთ ღრუბლოვანი ან ლოკალური რეჟიმი.',
      savedDescNormal: 'თქვენი მუდმივი წყაროები სწრაფი ყოველდღიური დუბლირებისთვის.',
      channelUnit: 'არხი',
      emptySaved: 'შენახული არხები ჯერ არ გაქვთ. დაასკანირეთ YouTube არხი ზემოთ და დააჭირეთ „არხის შენახვა“.',
      viewVideosBtn: 'ვიდეოების ნახვა',
      webChannel: 'ვებ-არხი',
    },
    billing: {
      title: 'ტარიფები და ყოველთვიური კვოტა',
      subtitle: 'უფასო JSON + Edge Neural TTS მუდამ ხელმისაწვდომია. Studio Pro და Agency VIP ხსნის მრავალხმიან არხებს, ღრუბლოვან არქივს და მაღალ კვოტას.',
      signInSync: 'შესვლა კვოტის სინქრონიზაციისთვის',
      activePlan: 'აქტიური პაკეტი',
      usedMinutes: 'გამოყენებული წუთები (ამ თვეში)',
      renderedVideos: 'დარენდერებული ვიდეოები',
      reqSent: 'პაკეტის შეცვლის მოთხოვნა გაგზავნილია ადმინისტრატორთან.',
      monthlyQuota: 'თვიური კვოტა',
      speakerChannels: 'დიქტორის არხები',
      projectsArchive: 'პროექტების არქივი',
      currentPlanBtn: 'თქვენი მიმდინარე პაკეტი',
      basePlanBtn: 'საბაზისო პაკეტი',
      signInActivate: 'შესვლა გასააქტიურებლად',
      requestUpgradeSuffix: '-ზე გადასვლის მოთხოვნა',
      reqDrawerTitle: 'მოთხოვნა პაკეტზე:',
      reqDrawerDesc: 'თქვენი მოთხოვნა გაიგზავნება ადმინისტრატორის პანელში და დადასტურებისთანავე გაგიაქტიურდებათ.',
      reqNotePlaceholder: 'არასავალდებულო კომენტარი (მაგ., YouTube არხის სახელი, სტუდიის ზომა ან კონტაქტი)...',
      sendReqBtn: 'მოთხოვნის გაგზავნა',
      sendingReqBtn: 'იგზავნება...',
      historyTitle: 'თქვენი მოთხოვნების ისტორია',
      statusPending: 'განხილვის პროცესშია',
      statusApproved: 'დადასტურებულია',
      statusRejected: 'უარყოფილია',
    },
    admin: {
      title: 'ადმინისტრატორის სამართავი კონსოლი',
      subtitle: 'მომხმარებლების, სატარიფო პაკეტების, კვოტებისა და პლატფორმის გლობალური პარამეტრების მართვა.',
      kpiUsers: 'რეგისტრირებული მომხმარებელი',
      kpiPaid: 'Pro / Agency პაკეტები',
      kpiPending: 'განსახილველი მოთხოვნა',
      kpiRenders: 'ჯამური რენდერები',
      requestsTitle: 'პაკეტის შეცვლის მოთხოვნები',
      activeUnit: 'აქტიური',
      emptyRequests: 'პაკეტის შეცვლის მოთხოვნები ჯერ არ შემოსულა.',
      approveBtn: 'დადასტურება',
      rejectBtn: 'უარყოფა',
      usersTitle: 'მომხმარებლების მართვა',
      searchPlaceholder: 'სახელი ან ელფოსტა...',
      colUser: 'მომხმარებელი',
      colPlan: 'პაკეტი',
      colRole: 'როლი',
      colUsage: 'გამოყენება',
      colAction: 'მოქმედება',
      roleUser: 'მომხმარებელი',
      roleAdmin: 'ადმინი',
      resetQuotaBtn: 'განულება',
      configTitle: 'პლატფორმის პარამეტრები და გლობალური შეტყობინება',
      configSubtitle: 'მართეთ ტარიფების ყოველთვიური წუთების ლიმიტი და მომხმარებლებისთვის ხილული ბანერი.',
      starterLimit: 'Starter ლიმიტი (წუთი/თვე)',
      proLimit: 'Pro ლიმიტი (წუთი/თვე)',
      agencyLimit: 'Agency ლიმიტი (წუთი/თვე)',
      announcementLabel: 'გლობალური განცხადების ტექსტი (მაქს. 280 სიმბოლო)',
      announcementPlaceholder: 'მაგ.: დაემატა მრავალხმიანი მიქშერი და YouTube არხების იმპორტი!',
      announcementToggle: 'განცხადების ჩვენება სტუდიის ზედა ზოლში',
      saveConfigBtn: 'პარამეტრების შენახვა',
      userUpdatedMsg: 'მომხმარებლის მონაცემები წარმატებით განახლდა.',
      reqApprovedMsg: 'მოთხოვნა დადასტურდა და პაკეტი გააქტიურდა.',
      reqRejectedMsg: 'მოთხოვნა უარყოფილია.',
      configSavedMsg: 'პლატფორმის პარამეტრები შენახულია.',
    },
  },
  en: {
    brandSub: 'Dubbing Studio',
    views: {
      studio: 'Video Studio',
      audio_studio: 'Audio Studio',
      projects: 'Projects Archive',
      channels: 'Channel Importer',
      billing: 'Plans & Quota',
      admin: 'Admin Console',
    },
    common: {
      collapse: 'Collapse',
      expand: 'Expand',
      clear: 'Clear',
      delete: 'Delete',
      cancel: 'Cancel',
      save: 'Save',
      saving: 'Saving...',
      refresh: 'Refresh',
      open: 'Open',
      all: 'All',
      choose: 'Choose',
      upload: 'Upload',
      cloud: 'Cloud',
      local: 'Local',
      session: 'Session',
      segments: 'segments',
      channels: 'channels',
      minutes: 'min',
      videos: 'videos',
      free: 'Free',
      active: 'Active',
      shown: 'Showing',
    },
    errorBoundary: {
      title: 'Temporary Studio Interruption',
      fallbackMsg: 'An unexpected error occurred. Please reload the studio.',
      reloadBtn: 'Reload Application',
    },
    sessionBanner: {
      title: 'Preview Session Verification Needed (Cookie check)',
      description:
        'The browser blocked or refreshed the preview session cookie inside the embedded frame. Your selected video and JSON are preserved — verify below or open in a full tab.',
      verifyRetryBtn: 'Verify & Continue',
      verifyOnlyBtn: 'Verify Session',
      verifyingBtn: 'Verifying...',
      openFullTabBtn: 'Open Full Tab',
      reloadBtn: 'Reload',
      dismissLabel: 'Dismiss',
      restoredToast: 'Session restored — you can continue working.',
      restoredRetryingToast: 'Session restored — resuming video preparation automatically...',
      stillBlockedToast:
        'Cookies are still blocked in the embedded preview. Click "Open Full Tab" to continue.',
    },
    nav: {
      videoShort: 'Video',
      audioShort: 'Audio',
      projectsShort: 'Archive',
      channelsShort: 'Channels',
      menuShort: 'Menu',
      videoStudio: 'Video Studio (MP4)',
      audioStudio: 'Audio Studio (JSON)',
      projectsArchive: 'Projects Archive',
      channelsImport: 'Channel Importer',
      billingQuota: 'Plans & Quota',
      adminPanel: 'Admin Console',
      collapsePanel: 'Collapse sidebar',
      expandPanel: 'Expand sidebar',
      openMenu: 'Open navigation',
      closeMenu: 'Close menu',
    },
    header: {
      videoTab: 'Video',
      audioTab: 'Audio',
      newProject: 'New',
      saveProject: 'Save',
      saving: 'Saving...',
      storageMode: 'Storage Mode',
      storageLabels: {
        cloud: 'Cloud (Firebase)',
        local: 'Local Browser',
        session: 'Session Only',
      },
      storageShort: {
        cloud: 'Cloud',
        local: 'Local',
        session: 'Session',
      },
      storageCloudHint: 'Sign in with Google to enable cloud sync',
      dayMode: 'Day Mode',
      nightMode: 'Night Mode',
      uiLanguage: 'Interface Language',
      dubbingLanguage: 'Target Translation / Voice Language',
      signIn: 'Sign In',
      signOut: 'Sign Out',
      switchAccount: 'Switch Account',
      signingIn: 'Signing in...',
      signingOut: 'Signing out...',
      switchingAccount: 'Choosing account...',
      signInOtherAccount: 'Sign in with another account',
      openInNewTab: 'Open in New Tab',
      retrySignIn: 'Try Again (Popup)',
      redirectSignIn: 'Sign in with Redirect',
      copyDomain: 'Copy Domain',
      domainCopied: 'Domain copied',
      continueLocal: 'Continue Locally',
      authModalTitle: 'Sign in with Google',
      authModalDesc: 'Choose your preferred sign-in method. If your browser blocks popups, use Redirect sign-in.',
      authSignedInToast: 'Signed in successfully — cloud sync is active.',
      authSwitchedToast: 'Account switched successfully.',
      authSignedOutToast: 'Signed out. You can now sign in with another account.',
      profileSyncWarning: 'Signed in, but cloud profile sync is temporarily unavailable.',
      iframeAuthHint: 'If Google blocks popups inside preview, open the app in a standalone tab.',
      guestUser: 'Guest',
      adminBadge: 'Admin',
      quotaUsed: 'Monthly Renders',
      renderingLive: 'Rendering',
      processingLive: 'Processing',
      openActiveJob: 'Jump to active render',
    },
    plans: {
      free: 'Starter Free',
      pro: 'Studio Pro',
      agency: 'Agency VIP',
    },
    studioTabs: {
      source: 'Source',
      editor: 'Editor',
      mixer: 'Mixer',
      export: 'Export',
      collapseAll: 'Collapse All',
      expandAll: 'Expand All',
    },
    dubbing: {
      targetLangLabel: 'Target Translation & Dubbing Language',
      targetLangHintVideo: 'Choose which language to translate and dub the video into (Free Edge Neural + 8 character voices)',
      targetLangHintAudio: 'Choose output voice language; optionally auto-translate pasted JSON in 1 click',
      translateBtn: 'Translate to Target Language',
      translatingBtn: 'Translating...',
      translatedToast: 'Segments translated successfully into target language.',
      newProjectToastVideo: 'Video Studio reset for a new project.',
      newProjectToastAudio: 'Audio Studio reset for a new project.',
      themeDayToast: 'Switched to Day Luxury Mode.',
      themeNightToast: 'Switched to Night VIP Mode.',
    },
    source: {
      title: 'Video & Translation Source',
      subtitle: 'Upload a video or paste a link, then drop JSON prepared in Gemini Chat (100% free) or run automatic AI analysis.',
      activeSource: 'Active source',
      clickToExpand: 'Click to expand',
      tabJson: 'Ready JSON — from Gemini Chat (Free)',
      tabAi: 'Automatic AI Translation (Gemini API)',
      tabAudioOnly: 'JSON Only → Free Audio (No Video)',
      videoUrlLabel: 'Video URL (YouTube, TikTok, Instagram, Facebook, or direct MP4)',
      videoUrlPlaceholder: 'https://example.com/video.mp4 or social media link',
      orUploadLocal: 'or upload local video',
      dropzoneTitle: 'Drag & drop video here or click to browse',
      dropzoneHint: 'MP4 · MOV · WEBM · MKV · Max 500 MB',
      cookiesToggle: 'Optional cookies.txt (if social platform blocks direct download)',
      cookiesEmpty: 'Not selected (deleted immediately after download)',
      jsonLabel: 'Paste JSON prepared in Gemini Chat',
      copyPrompt: 'Gemini Prompt',
      promptCopied: 'Prompt Copied',
      uploadJson: 'Upload .JSON',
      sample: 'Sample',
      autoRenderLabel: 'Automatically start dubbing & MP4 mastering',
      prepareBtn: 'Prepare Video & Load Segments',
      prepareAiBtn: 'Run AI Transcription & Translation',
      geminiMissing: 'GEMINI_API_KEY is not configured on the server. Add the key on the server for auto AI analysis, or switch to the free "Ready JSON" tab.',
      sourceLangLabel: 'Original Video Language',
      modelLabel: 'Gemini AI Model',
      aiInfoHint: 'The server will download the video, transcribe all timestamps with Gemini AI, and translate into your selected target language.',
      logsTitle: 'Processing Activity',
      readyVideo: 'Video ready',
      missingVideo: 'Add video or URL',
      readyJson: 'JSON segments ready',
      missingJson: 'Paste or upload segments JSON',
      invalidJson: 'Fix JSON format',
      readyGemini: 'AI server ready',
      missingGemini: 'GEMINI_API_KEY missing on server',
      checkingServer: 'Checking server...',
      switchToReadyJson: 'Switch to Ready JSON (Free)',
      insertSampleQuick: 'Insert Sample',
    },
    editor: {
      title: 'Sync Studio & Segment Editor',
      subtitle: 'Verify timing alignment against the video, use quick status filters, or shift all timestamps globally.',
      newSegment: 'New Segment',
      videoLoading: 'Loading video preview...',
      subtitlePlaceholder: 'Subtitles will appear during playback...',
      subtitleTopHint: 'Subtitles are displayed at the top edge of the frame',
      posBelow: 'Below',
      posTop: 'Top',
      fit: 'Fits',
      tight: 'Tight',
      overflow: 'Overflow',
      digits: 'Digits',
      shiftAllLabel: 'Global timecode shift:',
      digitsWarning: 'segments contain digits — spell out numbers as words in tts_text for natural speech synthesis.',
      searchPlaceholder: 'Search (#, translation, original)...',
      allToCh1: 'All → Ch 1',
      dialogueAlt: 'Dialogue 1↔2',
      emptyFiltered: 'No segments match the selected filter.',
      originalLabel: 'Original Text',
      translatedLabel: 'Translated Subtitle',
      ttsLabel: 'TTS Speech Text',
      splitTitle: 'Split segment',
      deleteTitle: 'Delete segment',
    },
    mixer: {
      title: 'Multi-Speaker TTS Mixer & Mastering',
      subtitle: 'Configure character voices (8 profiles), background music balance, and render the final lossless MP4.',
      channelsTitle: 'Speaker Channels',
      addChannel: 'Add Channel',
      previewVoice: 'Test Voice',
      audioMixTitle: 'Background Music & Vocal Isolation',
      mixKeepMusic: 'Keep Music + Suppress Vocals (Free FFmpeg)',
      mixKeepMusicDesc: 'Stereo phase cancellation + dynamic ducking — best free balance.',
      mixPureDub: 'Pure Dubbed Voice Only (No Original Audio)',
      mixPureDubDesc: 'Removes original audio completely so only crisp dubbed speech plays.',
      mixCustomAi: 'Upload Custom Instrumental / AI Demucs',
      mixCustomAiDesc: 'Upload a clean instrumental track or use server-side AI Demucs.',
      bgUploaded: 'Instrumental uploaded',
      bgNotUploaded: 'No instrumental uploaded yet',
      uploadAudio: 'Upload Audio',
      replicateActive: 'Replicate AI Demucs is active on the server (using secure server credentials).',
      replicateInactive: 'AI Demucs is not enabled on the server — upload an instrumental or use the free FFmpeg filter.',
      bgVolumeLabel: 'Background Music Level',
      vocalSuppressionLabel: 'Original Vocal Suppression',
      suppressionStrong: 'Strong',
      suppressionMed: 'Medium',
      suppressionSoft: 'Soft',
      signalChainLabel: 'Signal Chain:',
      maxSpeedLabel: 'Max Auto-Speed',
      strictSyncLabel: 'Strict Synchronization (Zero Drift)',
      embedSubtitlesLabel: 'Generate Subtitles (WebVTT + .SRT)',
      renderBtn: 'Dub & Master Final MP4',
      renderingBtn: 'Mastering Audio & Video...',
    },
    result: {
      title: 'Master Dubbed Video & Export Files',
      subtitle: 'Original dialogue has been replaced with synchronized dubbing. Compare instantly in A/B mode and download masters.',
      readySummaryPrefix: 'Ready to download',
      placedLabel: 'Placed Phrases',
      avgShiftLabel: 'Avg Sync Offset',
      maxSpeedLabel: 'Peak Tempo Factor',
      qualityLabel: 'Video Stream',
      qualityValue: '100% Lossless (H.264 Copy)',
      qualityCopy: '100% Lossless (H.264 Copy)',
      qualityTranscoded: 'H.264 (Browser-Optimized)',
      abCompareLabel: 'Instant A/B Compare (same timestamp):',
      abDubbed: 'Dubbed Master',
      abOriginal: 'Original',
      playerFallbackLoading: 'Loading video via authenticated Blob fallback...',
      playerErrorTitle: 'Browser player could not open the video',
      playerErrorHint: 'Click retry or download the finished MP4 file directly.',
      playerRetryBtn: 'Retry Playback',
      downloadsTitle: 'Download Master Assets',
      dlMp4: 'Final Dubbed Video (.MP4)',
      dlMp4WithSubs: 'Download with Subtitles (.MP4)',
      dlMp4NoSubs: 'Download without Subtitles (.MP4)',
      dlMp4Preparing: 'Embedding subtitles...',
      dlMp4SubsNote: 'Includes a toggleable mov_text subtitle track that can be turned on or off in supported players.',
      dlMp3: 'Dubbed Voice Only (.MP3)',
      dlWav: 'Lossless Voice Master (.WAV)',
      dlBg: 'Extracted Background Music (.MP3)',
      dlSrt: 'Synchronized Subtitles (.SRT)',
      dlJson: 'Sync Audit Report (.JSON)',
      auditTitle: 'Synchronization Accuracy Audit',
      colOrig: 'Original (start–end)',
      colActual: 'Actual (start–end)',
      colShift: 'Offset',
      colSpeed: 'Speed',
      colEngine: 'TTS Engine',
      colText: 'Text',
    },
    audioStudio: {
      title: 'JSON → Full Audio Studio (No Video Required)',
      subtitle: 'Paste any JSON script, pick target language and up to 6 character channels — build studio MP3, WAV & SRT instantly.',
      projectTitlePlaceholder: 'Project title...',
      copyPrompt: 'Gemini Prompt',
      promptCopied: 'Copied',
      uploadJson: 'Upload .JSON',
      sampleBtn: 'Sample',
      timingSequential: 'Sequential (with pauses)',
      timingTimecoded: 'Timecoded (exact timestamps)',
      generateBtn: 'Generate Free Audio (MP3 + WAV)',
      generatingBtn: 'Synthesizing Audio Master...',
      readyToast: 'Audio master (MP3 + WAV) is ready!',
      dlMp3: 'Download Audio (.MP3)',
      dlWav: 'Lossless Master (.WAV)',
      dlSrt: 'Subtitles (.SRT)',
      dlJson: 'Timing Report (.JSON)',
    },
    projects: {
      title: 'Projects Archive',
      descCloud: 'Your dubbing projects are synced securely in the cloud (Firestore).',
      descLocal: 'Projects are stored locally in your browser without requiring an account.',
      descSession: 'Session-only mode is active — new projects are not saved to disk or cloud.',
      clearLocal: 'Clear Local Data',
      newProject: 'New Project',
      searchPlaceholder: 'Search projects...',
      statusDraft: 'Draft',
      statusReady: 'Ready to Render',
      statusCompleted: 'Completed',
      emptyTitle: 'No saved projects yet',
      emptyDesc: 'Load segments or complete a render in the studio and click "Save" — all translations, timecodes, and speaker mixers will appear here.',
      goToStudio: 'Go to Studio',
      speakerChannels: 'speaker channels',
    },
    channels: {
      title: 'YouTube & Social Channel Importer',
      subtitle: 'Paste a YouTube channel, playlist, or video page URL — the server lists videos without downloading and opens any item in Studio in 1 click.',
      urlPlaceholder: 'https://www.youtube.com/@ChannelName/videos or playlist URL',
      scanBtn: 'Scan Channel',
      scanningBtn: 'Scanning...',
      foundVideos: 'Found',
      filterPlaceholder: 'Filter videos...',
      savedBadge: 'Saved',
      saveChannelBtn: 'Save Channel',
      emptyVideos: 'No videos found for this channel or filter.',
      openInStudio: 'Open in Studio',
      savedChannelsTitle: 'Saved Channels',
      savedDescSession: 'Channels are not saved in session-only mode. Switch to Cloud or Local storage to save bookmarks.',
      savedDescNormal: 'Your favorite sources for fast daily dubbing.',
      channelUnit: 'channels',
      emptySaved: 'No saved channels yet. Scan a YouTube channel above and click "Save Channel".',
      viewVideosBtn: 'Browse Videos',
      webChannel: 'Web Channel',
    },
    billing: {
      title: 'Plans & Monthly Quota',
      subtitle: 'Free JSON + Edge Neural TTS is always available. Studio Pro and Agency VIP unlock full multi-speaker channels, cloud archive, and higher quotas.',
      signInSync: 'Sign in to sync quota',
      activePlan: 'Active Plan',
      usedMinutes: 'Minutes Used (This Month)',
      renderedVideos: 'Rendered Projects',
      reqSent: 'Your upgrade request has been sent to the administrator.',
      monthlyQuota: 'Monthly Quota',
      speakerChannels: 'Speaker Channels',
      projectsArchive: 'Projects Archive',
      currentPlanBtn: 'Your Current Plan',
      basePlanBtn: 'Base Plan',
      signInActivate: 'Sign In to Upgrade',
      requestUpgradeSuffix: ' Upgrade Request',
      reqDrawerTitle: 'Request Plan Upgrade:',
      reqDrawerDesc: 'Your request will appear in the admin console and activate immediately upon approval.',
      reqNotePlaceholder: 'Optional note (e.g., YouTube channel name, studio volume, or contact)...',
      sendReqBtn: 'Submit Request',
      sendingReqBtn: 'Submitting...',
      historyTitle: 'Your Upgrade Requests',
      statusPending: 'Pending Review',
      statusApproved: 'Approved',
      statusRejected: 'Rejected',
    },
    admin: {
      title: 'Administrator Control Console',
      subtitle: 'Manage user accounts, subscription tiers, monthly quotas, and global platform announcements.',
      kpiUsers: 'Registered Users',
      kpiPaid: 'Pro / Agency Plans',
      kpiPending: 'Pending Requests',
      kpiRenders: 'Total Renders',
      requestsTitle: 'Plan Upgrade Requests',
      activeUnit: 'pending',
      emptyRequests: 'No plan upgrade requests have been submitted yet.',
      approveBtn: 'Approve',
      rejectBtn: 'Reject',
      usersTitle: 'User Directory',
      searchPlaceholder: 'Name or email...',
      colUser: 'User',
      colPlan: 'Plan',
      colRole: 'Role',
      colUsage: 'Usage',
      colAction: 'Action',
      roleUser: 'User',
      roleAdmin: 'Admin',
      resetQuotaBtn: 'Reset',
      configTitle: 'Platform Settings & Global Banner',
      configSubtitle: 'Configure monthly minute limits per tier and broadcast an announcement banner across the studio.',
      starterLimit: 'Starter Limit (min/month)',
      proLimit: 'Pro Limit (min/month)',
      agencyLimit: 'Agency Limit (min/month)',
      announcementLabel: 'Global Announcement Text (max 280 chars)',
      announcementPlaceholder: 'e.g. Multi-language dubbing and YouTube channel importer are live!',
      announcementToggle: 'Display announcement banner at top of Studio',
      saveConfigBtn: 'Save Platform Settings',
      userUpdatedMsg: 'User account updated successfully.',
      reqApprovedMsg: 'Request approved and user tier upgraded.',
      reqRejectedMsg: 'Request rejected.',
      configSavedMsg: 'Platform settings saved.',
    },
  },
  ru: {
    brandSub: 'Студия дубляжа',
    views: {
      studio: 'Видео студия',
      audio_studio: 'Аудио студия',
      projects: 'Архив проектов',
      channels: 'Импорт каналов',
      billing: 'Тарифы и квота',
      admin: 'Админ панель',
    },
    common: {
      collapse: 'Свернуть',
      expand: 'Развернуть',
      clear: 'Очистить',
      delete: 'Удалить',
      cancel: 'Отмена',
      save: 'Сохранить',
      saving: 'Сохранение...',
      refresh: 'Обновить',
      open: 'Открыть',
      all: 'Все',
      choose: 'Выбрать',
      upload: 'Загрузить',
      cloud: 'Облако',
      local: 'Локально',
      session: 'Сессия',
      segments: 'сегментов',
      channels: 'каналов',
      minutes: 'мин',
      videos: 'видео',
      free: 'Бесплатно',
      active: 'Активен',
      shown: 'Показано',
    },
    errorBoundary: {
      title: 'Временный сбой студии',
      fallbackMsg: 'Произошла непредвиденная ошибка. Пожалуйста, обновите страницу.',
      reloadBtn: 'Обновить приложение',
    },
    sessionBanner: {
      title: 'Требуется проверка сессии превью (Cookie check)',
      description:
        'Браузер временно ограничил или обновил Cookie во встроенном окне. Выбранное видео и JSON сохранены — проверьте сессию или откройте студию в полной вкладке.',
      verifyRetryBtn: 'Проверить и продолжить',
      verifyOnlyBtn: 'Проверить сессию',
      verifyingBtn: 'Проверка...',
      openFullTabBtn: 'Открыть в новой вкладке',
      reloadBtn: 'Обновить',
      dismissLabel: 'Закрыть',
      restoredToast: 'Сессия восстановлена — можно продолжать работу.',
      restoredRetryingToast: 'Сессия восстановлена — подготовка видео продолжается автоматически...',
      stillBlockedToast:
        'Во встроенном превью Cookie всё ещё ограничены. Нажмите «Открыть в новой вкладке».',
    },
    nav: {
      videoShort: 'Видео',
      audioShort: 'Аудио',
      projectsShort: 'Архив',
      channelsShort: 'Каналы',
      menuShort: 'Меню',
      videoStudio: 'Видео студия (MP4)',
      audioStudio: 'Аудио студия (JSON)',
      projectsArchive: 'Архив проектов',
      channelsImport: 'Импорт каналов',
      billingQuota: 'Тарифы и квота',
      adminPanel: 'Админ панель',
      collapsePanel: 'Свернуть панель',
      expandPanel: 'Развернуть панель',
      openMenu: 'Открыть меню',
      closeMenu: 'Закрыть меню',
    },
    header: {
      videoTab: 'Видео',
      audioTab: 'Аудио',
      newProject: 'Новый',
      saveProject: 'Сохранить',
      saving: 'Сохранение...',
      storageMode: 'Режим хранения',
      storageLabels: {
        cloud: 'Облако (Firebase)',
        local: 'Локально',
        session: 'Только сессия',
      },
      storageShort: {
        cloud: 'Облако',
        local: 'Локал.',
        session: 'Сессия',
      },
      storageCloudHint: 'Войдите через Google для облачной синхронизации',
      dayMode: 'Дневной режим',
      nightMode: 'Ночной режим',
      uiLanguage: 'Язык интерфейса',
      dubbingLanguage: 'Язык перевода и озвучки',
      signIn: 'Войти',
      signOut: 'Выйти',
      switchAccount: 'Сменить аккаунт',
      signingIn: 'Вход...',
      signingOut: 'Выход...',
      switchingAccount: 'Выбор аккаунта...',
      signInOtherAccount: 'Войти в другой аккаунт',
      openInNewTab: 'Открыть в новой вкладке',
      retrySignIn: 'Повторить (Popup)',
      redirectSignIn: 'Войти через Redirect',
      copyDomain: 'Копировать домен',
      domainCopied: 'Домен скопирован',
      continueLocal: 'Продолжить локально',
      authModalTitle: 'Вход через Google',
      authModalDesc: 'Выберите удобный способ входа. Если браузер блокирует всплывающее окно, используйте вход через Redirect.',
      authSignedInToast: 'Вход выполнен — облачная синхронизация активна.',
      authSwitchedToast: 'Аккаунт успешно изменён.',
      authSignedOutToast: 'Вы вышли из аккаунта. Теперь можно войти под другим.',
      profileSyncWarning: 'Вход выполнен, но облачный профиль временно недоступен.',
      iframeAuthHint: 'Если Google блокирует окна в предпросмотре, откройте приложение в отдельной вкладке.',
      guestUser: 'Гость',
      adminBadge: 'Админ',
      quotaUsed: 'Рендеров в месяце',
      renderingLive: 'Озвучка',
      processingLive: 'Обработка',
      openActiveJob: 'Перейти к активному процессу',
    },
    plans: {
      free: 'Starter Бесплатно',
      pro: 'Studio Pro',
      agency: 'Agency VIP',
    },
    studioTabs: {
      source: 'Источник',
      editor: 'Редактор',
      mixer: 'Микшер',
      export: 'Экспорт',
      collapseAll: 'Свернуть все',
      expandAll: 'Развернуть все',
    },
    dubbing: {
      targetLangLabel: 'Целевой язык перевода и озвучки',
      targetLangHintVideo: 'Выберите язык перевода и дубляжа видео (бесплатный Edge Neural + 8 голосов персонажей)',
      targetLangHintAudio: 'Выберите язык озвучки; можно перевести JSON одним нажатием',
      translateBtn: 'Перевести на выбранный язык',
      translatingBtn: 'Перевод...',
      translatedToast: 'Сегменты успешно переведены на выбранный язык.',
      newProjectToastVideo: 'Видео студия готова к новому проекту.',
      newProjectToastAudio: 'Аудио студия готова к новому проекту.',
      themeDayToast: 'Включён дневной премиум-режим.',
      themeNightToast: 'Включён ночной VIP-режим.',
    },
    source: {
      title: 'Видео и источник перевода',
      subtitle: 'Загрузите видео или вставьте ссылку, добавьте JSON из чата Gemini (100% бесплатно) или включите автоматический AI-анализ.',
      activeSource: 'Активный источник',
      clickToExpand: 'Нажмите, чтобы развернуть',
      tabJson: 'Готовый JSON — из чата Gemini (Бесплатно)',
      tabAi: 'Автоматический AI перевод (Gemini API)',
      tabAudioOnly: 'Только JSON → Бесплатное аудио (без видео)',
      videoUrlLabel: 'Ссылка на видео (YouTube, TikTok, Instagram, Facebook или прямой MP4)',
      videoUrlPlaceholder: 'https://example.com/video.mp4 или ссылка из соцсети',
      orUploadLocal: 'или загрузите локальное видео',
      dropzoneTitle: 'Перетащите видео сюда или нажмите для выбора',
      dropzoneHint: 'MP4 · MOV · WEBM · MKV · Макс. 500 МБ',
      cookiesToggle: 'Дополнительный cookies.txt (если платформа блокирует загрузку)',
      cookiesEmpty: 'Не выбран (удаляется сразу после скачивания)',
      jsonLabel: 'Вставьте готовый JSON из чата Gemini',
      copyPrompt: 'Промпт Gemini',
      promptCopied: 'Скопировано',
      uploadJson: 'Загрузить .JSON',
      sample: 'Пример',
      autoRenderLabel: 'Автоматически запустить озвучку и сборку MP4',
      prepareBtn: 'Подготовить видео и загрузить сегменты',
      prepareAiBtn: 'AI транскрипция и перевод',
      geminiMissing: 'На сервере не задан GEMINI_API_KEY. Добавьте ключ на сервере для авто-анализа или используйте бесплатную вкладку «Готовый JSON».',
      sourceLangLabel: 'Язык оригинального видео',
      modelLabel: 'Модель Gemini AI',
      aiInfoHint: 'Сервер загрузит видео, выполнит точную транскрипцию с таймкодами через Gemini AI и переведёт на выбранный язык.',
      logsTitle: 'Ход обработки',
      readyVideo: 'Видео готово',
      missingVideo: 'Добавьте видео или ссылку',
      readyJson: 'JSON-сегменты готовы',
      missingJson: 'Вставьте или загрузите JSON сегментов',
      invalidJson: 'Исправьте формат JSON',
      readyGemini: 'AI-сервер готов',
      missingGemini: 'На сервере нет GEMINI_API_KEY',
      checkingServer: 'Проверка сервера...',
      switchToReadyJson: 'Перейти на «Готовый JSON»',
      insertSampleQuick: 'Вставить пример',
    },
    editor: {
      title: 'Студия синхронизации и редактор',
      subtitle: 'Проверьте совпадение фраз с видео, используйте быстрые фильтры или глобальный сдвиг таймкодов.',
      newSegment: 'Новый сегмент',
      videoLoading: 'Загрузка превью видео...',
      subtitlePlaceholder: 'Субтитры появятся при воспроизведении...',
      subtitleTopHint: 'Субтитры отображаются в верхней части кадра',
      posBelow: 'Снизу',
      posTop: 'Сверху',
      fit: 'В норме',
      tight: 'Плотно',
      overflow: 'Превышение',
      digits: 'С цифрами',
      shiftAllLabel: 'Сдвиг всех таймкодов:',
      digitsWarning: 'сегментах найдены цифры — для естественной дикции лучше записать числа словами в поле tts_text.',
      searchPlaceholder: 'Поиск (#, перевод, оригинал)...',
      allToCh1: 'Все → Канал 1',
      dialogueAlt: 'Диалог 1↔2',
      emptyFiltered: 'По выбранному фильтру сегменты не найдены.',
      originalLabel: 'Оригинальный текст',
      translatedLabel: 'Переведённый субтитр',
      ttsLabel: 'Текст для TTS озвучки',
      splitTitle: 'Разделить сегмент',
      deleteTitle: 'Удалить сегмент',
    },
    mixer: {
      title: 'Многоголосный TTS микшер и мастеринг',
      subtitle: 'Настройте голоса персонажей (8 профилей), баланс фоновой музыки и запустите сборку итогового MP4.',
      channelsTitle: 'Каналы дикторов',
      addChannel: 'Добавить канал',
      previewVoice: 'Тест голоса',
      audioMixTitle: 'Фоновая музыка и подавление вокала',
      mixKeepMusic: 'Сохранить музыку + подавить вокал (Бесплатный FFmpeg)',
      mixKeepMusicDesc: 'Фазовое подавление вокала и динамический дакинг — лучший бесплатный баланс.',
      mixPureDub: 'Только чистая озвучка (без оригинала)',
      mixPureDubDesc: 'Оригинальная дорожка полностью удаляется, звучит только чистый дубляж.',
      mixCustomAi: 'Свой инструментал / AI Demucs',
      mixCustomAiDesc: 'Загрузите чистый минус или используйте серверный AI Demucs.',
      bgUploaded: 'Инструментал загружен',
      bgNotUploaded: 'Инструментал не загружен',
      uploadAudio: 'Загрузить аудио',
      replicateActive: 'Replicate AI Demucs активен на сервере (защищённый серверный ключ).',
      replicateInactive: 'AI Demucs не настроен на сервере — загрузите инструментал или выберите бесплатный FFmpeg.',
      bgVolumeLabel: 'Громкость фоновой музыки',
      vocalSuppressionLabel: 'Подавление оригинального вокала',
      suppressionStrong: 'Сильное',
      suppressionMed: 'Среднее',
      suppressionSoft: 'Мягкое',
      signalChainLabel: 'Аудио цепочка:',
      maxSpeedLabel: 'Макс. авто-ускорение',
      strictSyncLabel: 'Строгая синхронизация (без дрейфа)',
      embedSubtitlesLabel: 'Создать субтитры (WebVTT + .SRT)',
      renderBtn: 'Озвучить и собрать MP4',
      renderingBtn: 'Идёт озвучка и сборка...',
    },
    result: {
      title: 'Готовое дублированное видео и файлы',
      subtitle: 'Оригинальная речь полностью заменена синхронизированным дубляжом. Сравните в A/B режиме и скачайте мастера.',
      readySummaryPrefix: 'Готово к скачиванию',
      placedLabel: 'Размещено фраз',
      avgShiftLabel: 'Средний сдвиг синхронизации',
      maxSpeedLabel: 'Макс. ускорение',
      qualityLabel: 'Качество видео',
      qualityValue: '100% без потерь (H.264 Copy)',
      qualityCopy: '100% без потерь (H.264 Copy)',
      qualityTranscoded: 'H.264 (оптимизировано для браузера)',
      abCompareLabel: 'Мгновенное A/B сравнение (на той же секунде):',
      abDubbed: 'Дубляж',
      abOriginal: 'Оригинал',
      playerFallbackLoading: 'Загрузка видео через защищённый канал (Blob)...',
      playerErrorTitle: 'Плеер браузера не смог открыть видео',
      playerErrorHint: 'Попробуйте загрузить снова или скачайте готовый MP4-файл.',
      playerRetryBtn: 'Повторить загрузку',
      downloadsTitle: 'Скачивание мастер-файлов',
      dlMp4: 'Итоговое дублированное видео (.MP4)',
      dlMp4WithSubs: 'Скачать с субтитрами (.MP4)',
      dlMp4NoSubs: 'Скачать без субтитров (.MP4)',
      dlMp4Preparing: 'Встраивание субтитров...',
      dlMp4SubsNote: 'Встроенная отключаемая дорожка субтитров (mov_text) — можно включать и выключать в плеерах.',
      dlMp3: 'Только дорожка озвучки (.MP3)',
      dlWav: 'Аудио без потерь (.WAV)',
      dlBg: 'Извлечённая фоновая музыка (.MP3)',
      dlSrt: 'Синхронизированные субтитры (.SRT)',
      dlJson: 'Отчёт синхронизации (.JSON)',
      auditTitle: 'Аудит точности синхронизации',
      colOrig: 'Оригинал (start–end)',
      colActual: 'Факт (start–end)',
      colShift: 'Сдвиг',
      colSpeed: 'Скорость',
      colEngine: 'Движок TTS',
      colText: 'Текст',
    },
    audioStudio: {
      title: 'JSON → Полная аудио студия (без видео)',
      subtitle: 'Вставьте любой JSON-текст, выберите язык и до 6 голосов персонажей — получите MP3, WAV и SRT за секунды.',
      projectTitlePlaceholder: 'Название проекта...',
      copyPrompt: 'Промпт Gemini',
      promptCopied: 'Скопировано',
      uploadJson: 'Загрузить .JSON',
      sampleBtn: 'Пример',
      timingSequential: 'Последовательно (с паузами)',
      timingTimecoded: 'По таймкодам (точное время)',
      generateBtn: 'Создать бесплатное аудио (MP3 + WAV)',
      generatingBtn: 'Генерация аудио-мастера...',
      readyToast: 'Аудио-мастер (MP3 + WAV) готов!',
      dlMp3: 'Скачать аудио (.MP3)',
      dlWav: 'Мастер без потерь (.WAV)',
      dlSrt: 'Субтитры (.SRT)',
      dlJson: 'Отчёт таймкодов (.JSON)',
    },
    projects: {
      title: 'Архив проектов',
      descCloud: 'Ваши проекты дубляжа синхронизируются в облаке (Firestore).',
      descLocal: 'Проекты сохраняются локально в вашем браузере (без аккаунта).',
      descSession: 'Включён режим сессии — новые проекты не сохраняются на диск или в облако.',
      clearLocal: 'Очистить локальные',
      newProject: 'Новый проект',
      searchPlaceholder: 'Поиск проекта...',
      statusDraft: 'Черновик',
      statusReady: 'Готов к рендеру',
      statusCompleted: 'Завершён',
      emptyTitle: 'Сохранённых проектов пока нет',
      emptyDesc: 'Загрузите сегменты или завершите рендер в студии и нажмите «Сохранить» — все переводы, таймкоды и микшер появятся здесь.',
      goToStudio: 'Перейти в студию',
      speakerChannels: 'каналов диктора',
    },
    channels: {
      title: 'Импорт YouTube и соц. каналов',
      subtitle: 'Вставьте ссылку на YouTube канал, плейлист или страницу видео — сервер быстро получит список и откроет любое видео в студии в 1 клик.',
      urlPlaceholder: 'https://www.youtube.com/@ChannelName/videos или ссылка на плейлист',
      scanBtn: 'Сканировать канал',
      scanningBtn: 'Сканирование...',
      foundVideos: 'Найдено',
      filterPlaceholder: 'Фильтр видео...',
      savedBadge: 'Сохранено',
      saveChannelBtn: 'Сохранить канал',
      emptyVideos: 'Видео по этому каналу или фильтру не найдены.',
      openInStudio: 'Открыть в студии',
      savedChannelsTitle: 'Сохранённые каналы',
      savedDescSession: 'В режиме сессии каналы не сохраняются. Выберите облачный или локальный режим.',
      savedDescNormal: 'Ваши постоянные источники для быстрого ежедневного дубляжа.',
      channelUnit: 'каналов',
      emptySaved: 'Сохранённых каналов пока нет. Просканируйте канал выше и нажмите «Сохранить канал».',
      viewVideosBtn: 'Смотреть видео',
      webChannel: 'Веб-канал',
    },
    billing: {
      title: 'Тарифы и месячная квота',
      subtitle: 'Бесплатный JSON + Edge Neural TTS доступен всегда. Studio Pro и Agency VIP открывают все каналы дикторов, облачный архив и повышенную квоту.',
      signInSync: 'Войти для синхронизации квоты',
      activePlan: 'Активный тариф',
      usedMinutes: 'Использовано минут (в этом месяце)',
      renderedVideos: 'Отрендерено проектов',
      reqSent: 'Запрос на смену тарифа отправлен администратору.',
      monthlyQuota: 'Месячная квота',
      speakerChannels: 'Каналы дикторов',
      projectsArchive: 'Архив проектов',
      currentPlanBtn: 'Ваш текущий тариф',
      basePlanBtn: 'Базовый тариф',
      signInActivate: 'Войти для активации',
      requestUpgradeSuffix: ' — запросить переход',
      reqDrawerTitle: 'Запрос на тариф:',
      reqDrawerDesc: 'Ваш запрос появится в админ-панели и активируется сразу после подтверждения.',
      reqNotePlaceholder: 'Необязательный комментарий (например, название канала, объём или контакт)...',
      sendReqBtn: 'Отправить запрос',
      sendingReqBtn: 'Отправка...',
      historyTitle: 'История ваших запросов',
      statusPending: 'На рассмотрении',
      statusApproved: 'Одобрен',
      statusRejected: 'Отклонён',
    },
    admin: {
      title: 'Панель управления администратора',
      subtitle: 'Управление пользователями, тарифами, квотами и глобальными объявлениями платформы.',
      kpiUsers: 'Зарегистрировано пользователей',
      kpiPaid: 'Тарифы Pro / Agency',
      kpiPending: 'Ожидающих запросов',
      kpiRenders: 'Всего рендеров',
      requestsTitle: 'Запросы на смену тарифа',
      activeUnit: 'активных',
      emptyRequests: 'Запросов на смену тарифа пока не поступало.',
      approveBtn: 'Одобрить',
      rejectBtn: 'Отклонить',
      usersTitle: 'Управление пользователями',
      searchPlaceholder: 'Имя или email...',
      colUser: 'Пользователь',
      colPlan: 'Тариф',
      colRole: 'Роль',
      colUsage: 'Использование',
      colAction: 'Действие',
      roleUser: 'Пользователь',
      roleAdmin: 'Админ',
      resetQuotaBtn: 'Сбросить',
      configTitle: 'Параметры платформы и глобальный баннер',
      configSubtitle: 'Настройте месячные лимиты минут для тарифов и текст объявления в шапке студии.',
      starterLimit: 'Лимит Starter (мин/мес)',
      proLimit: 'Лимит Pro (мин/мес)',
      agencyLimit: 'Лимит Agency (мин/мес)',
      announcementLabel: 'Текст глобального объявления (макс. 280 символов)',
      announcementPlaceholder: 'Напр.: Добавлен многоязычный дубляж и импорт YouTube каналов!',
      announcementToggle: 'Показывать объявление в верхней полосе студии',
      saveConfigBtn: 'Сохранить настройки',
      userUpdatedMsg: 'Данные пользователя успешно обновлены.',
      reqApprovedMsg: 'Запрос одобрен, тариф активирован.',
      reqRejectedMsg: 'Запрос отклонён.',
      configSavedMsg: 'Параметры платформы сохранены.',
    },
  },
};

export const UI_LANGUAGE_OPTIONS: Array<{
  code: UiLanguageCode;
  short: string;
  label: string;
}> = [
  { code: 'ka', short: 'KA', label: 'ქართული' },
  { code: 'en', short: 'EN', label: 'English' },
  { code: 'ru', short: 'RU', label: 'Русский' },
];

export function getUiText(lang: UiLanguageCode): UiDictionary {
  return UI_TRANSLATIONS[lang] || UI_TRANSLATIONS.ka;
}

export function getTargetLangDisplayName(
  code: TargetLanguageCode,
  uiLang: UiLanguageCode,
): string {
  const spec = getTargetLanguageSpec(code);
  if (uiLang === 'en') return `${spec.labelEn} (${spec.nativeName})`;
  if (uiLang === 'ru') return `${spec.labelRu} (${spec.nativeName})`;
  return spec.code === 'ka' ? spec.labelKa : `${spec.labelKa} (${spec.nativeName})`;
}
