package com.example.lark.service.impl;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.baomidou.mybatisplus.core.metadata.IPage;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.baomidou.mybatisplus.extension.service.impl.ServiceImpl;
import com.example.lark.common.BizException;
import com.example.lark.common.TicketDict;
import com.example.lark.dto.TicketCreateDTO;
import com.example.lark.entity.Ticket;
import com.example.lark.entity.TicketComment;
import com.example.lark.entity.TicketFlow;
import com.example.lark.entity.User;
import com.example.lark.mapper.TicketCommentMapper;
import com.example.lark.mapper.TicketFlowMapper;
import com.example.lark.mapper.TicketMapper;
import com.example.lark.service.TicketService;
import com.example.lark.service.UserService;
import com.example.lark.vo.TicketDetailVO;
import com.example.lark.vo.TicketStatsVO;
import jakarta.annotation.Resource;
import org.springframework.beans.BeanUtils;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@Service
public class TicketServiceImpl extends ServiceImpl<TicketMapper, Ticket>
        implements TicketService {

    private static final DateTimeFormatter DAY = DateTimeFormatter.ofPattern("yyyyMMdd");

    @Resource
    private TicketFlowMapper ticketFlowMapper;

    @Resource
    private TicketCommentMapper ticketCommentMapper;

    @Resource
    private UserService userService;

    // ==================== 查询 ====================

    @Override
    public IPage<Ticket> poolPage(Integer pageNum, Integer pageSize, String keyword, String type) {
        Page<Ticket> page = new Page<>(pageNum, pageSize);

        LambdaQueryWrapper<Ticket> wrapper = new LambdaQueryWrapper<>();
        // 工单池 = 状态待处理 且 还没人接单
        wrapper.eq(Ticket::getStatus, TicketDict.ST_PENDING)
               .isNull(Ticket::getHandlerId);

        applyKeywordAndType(wrapper, keyword, type);
        wrapper.orderByDesc(Ticket::getCreateTime);

        return this.page(page, wrapper);
    }

    @Override
    public IPage<Ticket> myPage(Long userId, String group,
                                Integer pageNum, Integer pageSize,
                                String keyword, String type) {
        Page<Ticket> page = new Page<>(pageNum, pageSize);

        LambdaQueryWrapper<Ticket> wrapper = new LambdaQueryWrapper<>();
        wrapper.eq(Ticket::getHandlerId, userId);

        // group=done 查已关闭，其余（active）查处理中
        if ("done".equals(group)) {
            wrapper.eq(Ticket::getStatus, TicketDict.ST_CLOSED);
        } else {
            wrapper.eq(Ticket::getStatus, TicketDict.ST_PROCESSING);
        }

        applyKeywordAndType(wrapper, keyword, type);
        wrapper.orderByDesc(Ticket::getUpdateTime);

        return this.page(page, wrapper);
    }

    @Override
    public IPage<Ticket> createdPage(Long userId, String group,
                                     Integer pageNum, Integer pageSize,
                                     String keyword, String type) {
        Page<Ticket> page = new Page<>(pageNum, pageSize);

        LambdaQueryWrapper<Ticket> wrapper = new LambdaQueryWrapper<>();
        wrapper.eq(Ticket::getCreatorId, userId);

        // all 不加状态条件；其余按状态精确查
        switch (group == null ? "all" : group) {
            case "pending" -> wrapper.eq(Ticket::getStatus, TicketDict.ST_PENDING);
            case "processing" -> wrapper.eq(Ticket::getStatus, TicketDict.ST_PROCESSING);
            case "closed" -> wrapper.eq(Ticket::getStatus, TicketDict.ST_CLOSED);
            case "canceled" -> wrapper.eq(Ticket::getStatus, TicketDict.ST_CANCELED);
            default -> {
                // all：已撤回的也显示，但排在最后（用状态排序做不到，交给时间倒序+前端标注即可）
            }
        }

        applyKeywordAndType(wrapper, keyword, type);
        wrapper.orderByDesc(Ticket::getCreateTime);

        return this.page(page, wrapper);
    }

    @Override
    public TicketDetailVO detail(Long id, Long currentUserId) {
        Ticket ticket = mustGet(id);

        List<TicketFlow> flows = ticketFlowMapper.selectList(
                new LambdaQueryWrapper<TicketFlow>()
                        .eq(TicketFlow::getTicketId, id)
                        .orderByAsc(TicketFlow::getCreateTime)
                        .orderByAsc(TicketFlow::getId)
        );

        List<TicketComment> comments = ticketCommentMapper.selectList(
                new LambdaQueryWrapper<TicketComment>()
                        .eq(TicketComment::getTicketId, id)
                        .orderByAsc(TicketComment::getCreateTime)
                        .orderByAsc(TicketComment::getId)
        );

        TicketDetailVO vo = new TicketDetailVO();
        BeanUtils.copyProperties(ticket, vo);
        vo.setFlows(flows);
        vo.setComments(comments);

        boolean pending = TicketDict.ST_PENDING.equals(ticket.getStatus());
        boolean processing = TicketDict.ST_PROCESSING.equals(ticket.getStatus());
        boolean mine = currentUserId != null;

        vo.setCanClaim(pending && ticket.getHandlerId() == null);
        vo.setCanTransfer(mine && processing && currentUserId.equals(ticket.getHandlerId()));
        vo.setCanClose(mine && processing && currentUserId.equals(ticket.getHandlerId()));
        vo.setCanCancel(mine && pending && ticket.getHandlerId() == null
                && currentUserId.equals(ticket.getCreatorId()));
        vo.setCanComment(mine && !TicketDict.ST_CANCELED.equals(ticket.getStatus()));
        return vo;
    }

    // ==================== 提交工单 ====================

    /**
     * 提交工单。
     *
     * 工单号规则：TK + yyyyMMdd + 3 位当日序号，例如 TK20261222007。
     * 并发下两个人可能算出同一个号，所以：
     * 1) 数据库给 ticket_no 建唯一索引（最终防线，DDL 里已建）；
     * 2) 这里捕获 DuplicateKeyException 重新取号重试，最多 3 次。
     * 只靠"先查最大号再 +1"是不安全的，那中间有窗口期。
     */
    @Override
    @Transactional(rollbackFor = Exception.class)
    public Ticket create(TicketCreateDTO dto, Long userId, String username) {
        String type = dto.getType().trim().toUpperCase();
        String priority = dto.getPriority().trim().toUpperCase();

        if (!TicketDict.validType(type)) {
            throw new BizException("工单类型不合法：" + dto.getType());
        }
        if (!TicketDict.validPriority(priority)) {
            throw new BizException("优先级不合法：" + dto.getPriority());
        }

        String title = dto.getTitle().trim();
        if (title.isEmpty()) {
            throw new BizException("请填写工单标题");
        }

        Ticket ticket = new Ticket();
        ticket.setTitle(title);
        ticket.setDescription(dto.getDescription() == null ? null : dto.getDescription().trim());
        ticket.setType(type);
        ticket.setPriority(priority);
        ticket.setStatus(TicketDict.ST_PENDING);
        ticket.setCreatorId(userId);
        ticket.setCreatorName(username);

        for (int attempt = 1; ; attempt++) {
            ticket.setTicketNo(nextTicketNo());
            try {
                this.save(ticket);
                break;
            } catch (DuplicateKeyException e) {
                if (attempt >= 3) {
                    throw new BizException("工单号生成冲突，请稍后重试");
                }
            }
        }

        recordFlow(ticket.getId(), TicketDict.AC_CREATE, userId, username,
                "提交工单：" + title);
        return ticket;
    }

    // ==================== 接单 ====================

    /**
     * 抢单：用「带条件的 UPDATE」保证并发安全。
     * 只有当工单仍是 PENDING 且 handler_id 为空时，更新才会影响 1 行。
     * 两个用户同时点接单，数据库行锁也只会让其中一个成功，另一个影响行数为 0。
     * 千万不要先 select 判断再 update，那样两人可能都读到 NULL 而重复接单。
     */
    @Override
    @Transactional(rollbackFor = Exception.class)
    public void claim(Long id, Long userId, String username) {
        LambdaUpdateWrapper<Ticket> wrapper = new LambdaUpdateWrapper<Ticket>()
                .eq(Ticket::getId, id)
                .eq(Ticket::getStatus, TicketDict.ST_PENDING)
                .isNull(Ticket::getHandlerId)
                .set(Ticket::getHandlerId, userId)
                .set(Ticket::getHandlerName, username)
                .set(Ticket::getStatus, TicketDict.ST_PROCESSING)
                // update(wrapper) 没有实体对象，自动填充 updateTime 不保证触发，这里显式设置
                .set(Ticket::getUpdateTime, LocalDateTime.now());

        boolean updated = this.update(wrapper);
        if (!updated) {
            throw new BizException("手慢了，工单已被其他人接单或状态已变化");
        }

        recordFlow(id, TicketDict.AC_CLAIM, userId, username, username + " 接单");
    }

    // ==================== 转派 ====================

    @Override
    @Transactional(rollbackFor = Exception.class)
    public void transfer(Long id, Long operatorId, String operatorName,
                         Long targetHandlerId, String remark) {
        Ticket ticket = mustGet(id);

        if (TicketDict.ST_CLOSED.equals(ticket.getStatus())) {
            throw new BizException("工单已关闭，不能转派");
        }
        // 只能转派自己名下的工单，防止直接调接口操作别人的工单
        if (!operatorId.equals(ticket.getHandlerId())) {
            throw new BizException("只能转派自己处理中的工单");
        }
        if (operatorId.equals(targetHandlerId)) {
            throw new BizException("不能转派给自己");
        }

        User target = userService.getById(targetHandlerId);
        if (target == null) {
            throw new BizException("目标处理人不存在");
        }

        ticket.setHandlerId(target.getId());
        ticket.setHandlerName(target.getUsername());
        ticket.setUpdateTime(LocalDateTime.now());
        this.updateById(ticket);

        String text = "转派给 " + target.getUsername()
                + (remark != null && !remark.isBlank() ? "：" + remark.trim() : "");
        recordFlow(id, TicketDict.AC_TRANSFER, operatorId, operatorName, text);
    }

    // ==================== 关闭 ====================

    @Override
    @Transactional(rollbackFor = Exception.class)
    public void close(Long id, Long operatorId, String operatorName, String remark) {
        Ticket ticket = mustGet(id);

        if (!operatorId.equals(ticket.getHandlerId())) {
            throw new BizException("只能关闭自己处理中的工单");
        }
        // 状态校验放在后端，不能信前端传来的状态
        if (!TicketDict.ST_PROCESSING.equals(ticket.getStatus())) {
            throw new BizException("只有处理中的工单才能关闭");
        }
        if (remark == null || remark.isBlank()) {
            throw new BizException("请填写处理结果 / 关闭说明");
        }

        ticket.setStatus(TicketDict.ST_CLOSED);
        ticket.setCloseRemark(remark.trim());
        ticket.setUpdateTime(LocalDateTime.now());
        this.updateById(ticket);

        recordFlow(id, TicketDict.AC_CLOSE, operatorId, operatorName, remark.trim());
    }

    // ==================== 撤回 ====================

    /**
     * 撤回和接单是同一类竞态：我点撤回的同时别人点了接单。
     * 所以先查一次给出友好提示，真正落库仍用带条件的 UPDATE 兜底，
     * 更新影响 0 行说明状态已经被别人改过。
     */
    @Override
    @Transactional(rollbackFor = Exception.class)
    public void cancel(Long id, Long userId, String username) {
        Ticket ticket = mustGet(id);

        if (!userId.equals(ticket.getCreatorId())) {
            throw new BizException("只能撤回自己提交的工单");
        }
        if (TicketDict.ST_CANCELED.equals(ticket.getStatus())) {
            throw new BizException("工单已撤回，无需重复操作");
        }
        if (!TicketDict.ST_PENDING.equals(ticket.getStatus())
                || ticket.getHandlerId() != null) {
            throw new BizException("工单已被接单，不能撤回");
        }

        boolean updated = this.update(new LambdaUpdateWrapper<Ticket>()
                .eq(Ticket::getId, id)
                .eq(Ticket::getCreatorId, userId)
                .eq(Ticket::getStatus, TicketDict.ST_PENDING)
                .isNull(Ticket::getHandlerId)
                .set(Ticket::getStatus, TicketDict.ST_CANCELED)
                .set(Ticket::getUpdateTime, LocalDateTime.now()));

        if (!updated) {
            throw new BizException("工单状态已变化，撤回失败，请刷新后重试");
        }

        recordFlow(id, TicketDict.AC_CANCEL, userId, username, "提交人撤回工单");
    }

    // ==================== 评论 ====================

    @Override
    @Transactional(rollbackFor = Exception.class)
    public TicketComment comment(Long id, Long userId, String username, String content) {
        Ticket ticket = mustGet(id);

        if (TicketDict.ST_CANCELED.equals(ticket.getStatus())) {
            throw new BizException("工单已撤回，不能再评论");
        }
        if (content == null || content.isBlank()) {
            throw new BizException("评论内容不能为空");
        }

        TicketComment c = new TicketComment();
        c.setTicketId(id);
        c.setContent(content.trim());
        c.setAuthorId(userId);
        c.setAuthorName(username);
        ticketCommentMapper.insert(c);
        return c;
    }

    // ==================== 概览 ====================

    @Override
    public TicketStatsVO stats(Long userId) {
        TicketStatsVO vo = new TicketStatsVO();

        vo.setPending(this.count(new LambdaQueryWrapper<Ticket>()
                .eq(Ticket::getStatus, TicketDict.ST_PENDING)
                .isNull(Ticket::getHandlerId)));
        vo.setProcessing(this.count(new LambdaQueryWrapper<Ticket>()
                .eq(Ticket::getStatus, TicketDict.ST_PROCESSING)));
        vo.setClosed(this.count(new LambdaQueryWrapper<Ticket>()
                .eq(Ticket::getStatus, TicketDict.ST_CLOSED)));
        vo.setTodayCreated(this.count(new LambdaQueryWrapper<Ticket>()
                .ge(Ticket::getCreateTime, LocalDate.now().atStartOfDay())));

        if (userId != null) {
            vo.setMineProcessing(this.count(new LambdaQueryWrapper<Ticket>()
                    .eq(Ticket::getHandlerId, userId)
                    .eq(Ticket::getStatus, TicketDict.ST_PROCESSING)));
            vo.setMineOpen(this.count(new LambdaQueryWrapper<Ticket>()
                    .eq(Ticket::getCreatorId, userId)
                    .in(Ticket::getStatus, TicketDict.ST_PENDING, TicketDict.ST_PROCESSING)));
        }

        // 数据库聚合，只回 6 行；PG 的列名是小写，这里做一次大小写兼容
        Map<String, Long> byType = new LinkedHashMap<>();
        for (Map<String, Object> row : this.baseMapper.countOpenByType()) {
            Object k = row.containsKey("type") ? row.get("type") : row.get("TYPE");
            Object v = row.containsKey("cnt") ? row.get("cnt") : row.get("CNT");
            if (k != null) {
                byType.put(String.valueOf(k), v == null ? 0L : ((Number) v).longValue());
            }
        }
        vo.setOpenByType(byType);
        return vo;
    }

    // ==================== 私有复用方法 ====================

    /** 生成当日下一个工单号；冲突由调用方重试 */
    private String nextTicketNo() {
        String prefix = "TK" + LocalDate.now().format(DAY);

        Ticket last = this.getOne(new LambdaQueryWrapper<Ticket>()
                .likeRight(Ticket::getTicketNo, prefix)
                .orderByDesc(Ticket::getTicketNo)
                .last("LIMIT 1"), false);

        int seq = 1;
        if (last != null && last.getTicketNo().length() > prefix.length()) {
            try {
                seq = Integer.parseInt(last.getTicketNo().substring(prefix.length())) + 1;
            } catch (NumberFormatException ignored) {
                seq = 1;
            }
        }
        // 超过 999 会变成 4 位，按字符串倒序取最大号会失真，
        // 但唯一索引保证不会重复，且一天 1000 单对内部系统足够，先留注释。
        return prefix + String.format("%03d", seq);
    }

    /** 关键词（标题 / 工单号）+ 类型筛选，pool / mine / created 共用 */
    private void applyKeywordAndType(LambdaQueryWrapper<Ticket> wrapper,
                                     String keyword, String type) {
        if (keyword != null && !keyword.isBlank()) {
            String kw = keyword.trim();
            wrapper.and(q -> q.like(Ticket::getTitle, kw)
                              .or().like(Ticket::getTicketNo, kw));
        }
        if (type != null && !type.isBlank()) {
            wrapper.eq(Ticket::getType, type);
        }
    }

    private Ticket mustGet(Long id) {
        Ticket ticket = this.getById(id);
        if (ticket == null) {
            throw new BizException("工单不存在");
        }
        return ticket;
    }

    /** 写一条流转记录；和工单更新在同一事务，要么都成功要么都回滚 */
    private void recordFlow(Long ticketId, String action,
                            Long operatorId, String operatorName, String remark) {
        TicketFlow flow = new TicketFlow();
        flow.setTicketId(ticketId);
        flow.setAction(action);
        flow.setOperatorId(operatorId);
        flow.setOperatorName(operatorName);
        flow.setRemark(remark);
        ticketFlowMapper.insert(flow);
    }
}
