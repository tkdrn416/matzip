// 콘솔의 전체 오류는 그대로 두고 GitHub 검사 결과에도 실패한 단언과 위치를 남긴다.
module.exports = function reportFailure(err) {
  console.error(err);
  if (process.env.GITHUB_ACTIONS) {
    const frame = err.stack?.match(/scripts\/(test_\w+\.js):(\d+):\d+/);
    const where = frame ? " file=scripts/" + frame[1] + ",line=" + frame[2] : "";
    const message = String(err).slice(0, 1000).replaceAll("%", "%25").replaceAll("\r", "%0D").replaceAll("\n", "%0A");
    console.log("::error" + where + "::" + message);
  }
  process.exit(1);
};
