mergeInto(LibraryManager.library, {
  OpenGardenWorkshop: function () {
    var path = window.location.pathname;
    var prefix = path.indexOf('/builds/') >= 0 ? path.split('/builds/')[0] + '/' : '/';
    window.location.assign(prefix + 'games.html');
  }
});
